import axios from "axios";
import sharp from "sharp";
import {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
  proto
} from "@whiskeysockets/baileys";
import crypto from "node:crypto";

const MAX_IMAGES = 5;

function clean(value, max = 100) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function smallImage(url) {
  const value = String(url || "");
  return value.includes("/originals/") ? value.replace("/originals/", "/474x/") : value;
}

function uniqueImages(results) {
  const seen = new Set();
  const output = [];
  for (const item of Array.isArray(results) ? results : []) {
    const image = String(item?.image || item?.image_url || item?.descarga || "");
    if (!/^https?:\/\//i.test(image) || seen.has(image)) continue;
    seen.add(image);
    output.push({ image, title: clean(item?.title || item?.titulo || "", 80) });
  }
  return output;
}

async function getPinterestImages(query) {
  // Conserva el orden de proveedores del comando Pinterest original.
  try {
    const response = await axios.get("https://tester-web.onrender.com/api/pinterest", {
      params: { query, limit: MAX_IMAGES },
      timeout: 12000
    });
    const items = Array.isArray(response.data?.results) ? response.data.results : [];
    const found = items
      .filter(item => item?.tipo === "imagen" && item?.descarga)
      .map(item => ({ image: item.descarga, title: item.titulo || "" }));
    if (found.length) return found;
  } catch {
    console.log("[pin2] CrizZapp no respondió; probando Natsu.");
  }

  try {
    const url = `https://natsu-api.darkcore.xyz/api/pinterest?q=${encodeURIComponent(query)}`;
    const response = await axios.get(url, { timeout: 10000 });
    if (Array.isArray(response.data?.results) && response.data.results.length) {
      return response.data.results;
    }
  } catch {
    console.log("[pin2] Natsu no respondió; probando Siputzx.");
  }

  try {
    const url = `https://api.siputzx.my.id/api/s/pinterest?query=${encodeURIComponent(query)}&type=image`;
    const response = await axios.get(url, { timeout: 12000 });
    if (Array.isArray(response.data?.data)) {
      return response.data.data.map(item => ({ image: item.image_url || item.url }));
    }
  } catch {
    console.log("[pin2] Siputzx no respondió.");
  }

  return [];
}

async function imageBuffer(url) {
  const response = await axios.get(smallImage(url), {
    responseType: "arraybuffer",
    timeout: 18000,
    headers: { "User-Agent": "Mozilla/5.0" }
  });

  return sharp(Buffer.from(response.data))
    .rotate()
    .resize({ width: 900, height: 1100, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
}

function interactiveNodes(isGroup) {
  const biz = {
    tag: "biz",
    attrs: isGroup ? {} : { biz_bot: "1" },
    content: [{
      tag: "interactive",
      attrs: { type: "native_flow", v: "1" },
      content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }]
    }]
  };
  return [biz];
}

async function sendSwipeCarousel(sock, jid, quoted, query, gallery) {
  if (typeof sock.waUploadToServer !== "function") {
    throw new Error("Esta conexión de Baileys no ofrece waUploadToServer; no puedo subir las imágenes al carrusel.");
  }
  if (typeof sock.relayMessage !== "function" || !sock.user?.id) {
    throw new Error("La conexión de WhatsApp no está lista para enviar el carrusel.");
  }

  const cards = [];
  for (let index = 0; index < gallery.length; index++) {
    const item = gallery[index];
    const media = await prepareWAMessageMedia(
      { image: item.buffer },
      { upload: sock.waUploadToServer }
    );

    cards.push(proto.Message.InteractiveMessage.create({
      header: proto.Message.InteractiveMessage.Header.create({
        title: `Imagen ${index + 1} de ${gallery.length}`,
        hasMediaAttachment: true,
        ...media
      }),
      body: proto.Message.InteractiveMessage.Body.create({
        text: item.title || clean(query, 70)
      }),
      footer: proto.Message.InteractiveMessage.Footer.create({
        text: "Pinterest · Desliza para ver más"
      }),
      nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
        buttons: []
      })
    }));
  }

  const interactiveMessage = proto.Message.InteractiveMessage.create({
    header: proto.Message.InteractiveMessage.Header.create({
      title: "Pinterest · Galería",
      hasMediaAttachment: false
    }),
    body: proto.Message.InteractiveMessage.Body.create({
      text: `Resultados para: ${clean(query, 90)}`
    }),
    footer: proto.Message.InteractiveMessage.Footer.create({
      text: ` ${cards.length} imágenes · Desliza horizontalmente »`
    }),
    carouselMessage: proto.Message.InteractiveMessage.CarouselMessage.create({
      cards,
      messageVersion: 1,
      carouselCardType: 1
    })
  });

  const isGroup = jid.endsWith("@g.us");
  const innerMessage = {
    messageContextInfo: {
      deviceListMetadata: {},
      deviceListMetadataVersion: 2
    },
    interactiveMessage
  };
  const messageContent = isGroup
    ? innerMessage
    : { viewOnceMessageV2: { message: innerMessage } };

  const message = generateWAMessageFromContent(jid, messageContent, {
    userJid: sock.user.id,
    messageId: crypto.randomBytes(16).toString("hex").toUpperCase(),
    quoted
  });

  await sock.relayMessage(jid, message.message, {
    messageId: message.key.id,
    additionalNodes: interactiveNodes(isGroup)
  });
  return message;
}

export default {
  command: ["pin2", "pinterest2"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config } = ctx;
    const query = args.join(" ").trim();

    if (!query) {
      return enviartexto(
        "🖼️ *PINTEREST 2 — CARRUSEL REAL*\n\n" +
        `Uso: ${config.prefix}pin2 <búsqueda>\n` +
        `Ejemplo: ${config.prefix}pin2 fondos anime\n\n` +
        "Envía una sola tarjeta interactiva que puedes deslizar horizontalmente."
      );
    }

    await sock.sendMessage(from, { react: { text: "🔎", key: m.key } });

    try {
      const found = uniqueImages(await getPinterestImages(query)).slice(0, MAX_IMAGES);
      if (!found.length) throw new Error("No encontré imágenes para esa búsqueda.");

      const downloaded = await Promise.allSettled(found.map(item => imageBuffer(item.image)));
      const gallery = downloaded
        .map((result, index) => result.status === "fulfilled"
          ? { buffer: result.value, title: found[index].title }
          : null)
        .filter(Boolean);

      if (!gallery.length) throw new Error("No pude descargar ninguna imagen.");

      await sendSwipeCarousel(sock, from, m, query, gallery);
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
    } catch (error) {
      console.error("[pin2] Error:", error);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } });
      await enviartexto(`❌ No pude enviar el carrusel: ${clean(error.message, 180)}`);
    }
  }
};
