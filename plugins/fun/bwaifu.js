/**
 * plugins/fun/bwaifu.js — búsqueda de personajes en Waifu.im.
 *
 * Busca por nombre de personaje usando las etiquetas públicas de Waifu.im,
 * descarga únicamente imágenes SFW y las presenta en un carrusel deslizable.
 */
import axios from "axios";
import sharp from "sharp";
import {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
  proto
} from "../../lib/baileys.js";
import crypto from "node:crypto";

const API = "https://api.waifu.im";
const MAX_CARDS = 5;
const MAX_TAGS = 1000;

function normalizar(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function texto(value, max = 90) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

async function obtenerEtiqueta(nombre) {
  const response = await axios.get(`${API}/tags`, {
    params: { Page: 1, PageSize: MAX_TAGS },
    headers: { "Accept-Version": "v7" },
    timeout: 12000
  });
  const tags = Array.isArray(response.data?.items)
    ? response.data.items
    : Array.isArray(response.data?.tags) ? response.data.tags : [];

  if (!tags.length) throw new Error("Waifu.im no devolvió su catálogo de etiquetas.");

  const buscado = normalizar(nombre);
  const exacta = tags.find(tag =>
    normalizar(tag.slug) === buscado || normalizar(tag.name) === buscado
  );
  if (exacta) return { tag: exacta, sugerencias: [] };

  const similares = tags
    .map(tag => ({ tag, slug: normalizar(tag.slug || tag.name) }))
    .filter(item => item.slug.includes(buscado) || buscado.includes(item.slug))
    .sort((a, b) => a.slug.length - b.slug.length)
    .slice(0, 5)
    .map(item => item.tag);

  return { tag: null, sugerencias: similares };
}

async function buscarImagenes(tag) {
  const response = await axios.get(`${API}/images`, {
    params: {
      IncludedTags: tag.slug || tag.name,
      IsNsfw: false,
      Page: 1,
      PageSize: 20
    },
    headers: { "Accept-Version": "v7" },
    timeout: 15000
  });

  const items = Array.isArray(response.data?.items) ? response.data.items : [];
  const vistos = new Set();
  return items.filter(item => {
    const url = String(item?.url || "");
    if (!/^https:\/\//i.test(url) || item.isNsfw === true || vistos.has(url)) return false;
    vistos.add(url);
    return true;
  }).slice(0, MAX_CARDS);
}

async function descargarImagen(url) {
  const response = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 18000,
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  return sharp(Buffer.from(response.data))
    .rotate()
    .resize({ width: 900, height: 1100, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
}

function nodosInteractivos(esGrupo) {
  return [{
    tag: "biz",
    attrs: esGrupo ? {} : { biz_bot: "1" },
    content: [{
      tag: "interactive",
      attrs: { type: "native_flow", v: "1" },
      content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }]
    }]
  }];
}

async function enviarCarrusel(sock, jid, citado, consulta, tag, imagenes) {
  if (typeof sock.waUploadToServer !== "function" || typeof sock.relayMessage !== "function" || !sock.user?.id) {
    throw new Error("La conexión de WhatsApp no permite enviar carruseles interactivos.");
  }

  const cards = [];
  for (let i = 0; i < imagenes.length; i++) {
    const item = imagenes[i];
    const media = await prepareWAMessageMedia(
      { image: item.buffer },
      { upload: sock.waUploadToServer }
    );
    const artistas = Array.isArray(item.artists)
      ? item.artists.map(artist => artist?.name).filter(Boolean).slice(0, 2).join(", ")
      : "";
    const etiquetas = Array.isArray(item.tags)
      ? item.tags.map(entry => entry?.name).filter(Boolean).slice(0, 3).join(" · ")
      : tag.name;

    cards.push(proto.Message.InteractiveMessage.create({
      header: proto.Message.InteractiveMessage.Header.create({
        title: `Resultado ${i + 1} · ${imagenes.length}`,
        hasMediaAttachment: true,
        ...media
      }),
      body: proto.Message.InteractiveMessage.Body.create({
        text: [texto(etiquetas, 100), artistas ? `Artista: ${texto(artistas, 65)}` : ""].filter(Boolean).join("\n")
      }),
      footer: proto.Message.InteractiveMessage.Footer.create({
        text: "Waifu.im · Contenido SFW"
      }),
      nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
        buttons: []
      })
    }));
  }

  const interactiveMessage = proto.Message.InteractiveMessage.create({
    header: proto.Message.InteractiveMessage.Header.create({
      title: "Waifu Search",
      hasMediaAttachment: false
    }),
    body: proto.Message.InteractiveMessage.Body.create({
      text: `Personaje: ${texto(consulta, 80)}\nEtiqueta encontrada: ${texto(tag.name || tag.slug, 70)}`
    }),
    footer: proto.Message.InteractiveMessage.Footer.create({
      text: `${cards.length} imágenes · Desliza horizontalmente »`
    }),
    carouselMessage: proto.Message.InteractiveMessage.CarouselMessage.create({
      cards,
      messageVersion: 1,
      carouselCardType: 1
    })
  });

  const message = generateWAMessageFromContent(jid, { interactiveMessage }, {
    userJid: sock.user.id,
    messageId: crypto.randomBytes(16).toString("hex").toUpperCase(),
    quoted: citado
  });

  await sock.relayMessage(jid, message.message, {
    messageId: message.key.id,
    additionalNodes: nodosInteractivos(jid.endsWith("@g.us"))
  });
  return message;
}

export default {
  command: ["bwaifu", "buscarwaifu", "waifusearch", "waifus"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, PREFIX } = ctx;
    const consulta = args.join(" ").trim();

    if (!consulta) {
      return enviartexto(
        "🌸 *WAIFU SEARCH — CARRUSEL*\n\n" +
        `Uso: ${PREFIX}bwaifu <nombre del personaje>\n` +
        `Ejemplo: ${PREFIX}bwaifu Marin Kitagawa\n\n` +
        "Busca etiquetas de personajes en Waifu.im y muestra hasta cinco imágenes SFW en un carrusel deslizable."
      );
    }

    await sock.sendMessage(from, { react: { text: "🔎", key: m.key } });
    try {
      const { tag, sugerencias } = await obtenerEtiqueta(consulta);
      if (!tag) {
        const opciones = sugerencias.length
          ? `\n\nEtiquetas parecidas:\n${sugerencias.map(item => `• ${item.name || item.slug}`).join("\n")}`
          : "";
        throw new Error(`No encontré una etiqueta para «${texto(consulta, 70)}» en Waifu.im.${opciones}`);
      }

      const found = await buscarImagenes(tag);
      if (!found.length) throw new Error(`La etiqueta «${tag.name || tag.slug}» no tiene imágenes SFW disponibles.`);

      const descargadas = await Promise.allSettled(found.map(item => descargarImagen(item.url)));
      const galeria = descargadas
        .map((resultado, index) => resultado.status === "fulfilled"
          ? { ...found[index], buffer: resultado.value }
          : null)
        .filter(Boolean);

      if (!galeria.length) throw new Error("Encontré imágenes, pero no pude descargar ninguna.");
      await enviarCarrusel(sock, from, m, consulta, tag, galeria);
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
    } catch (error) {
      console.error("[bwaifu] Error:", error);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } });
      await enviartexto(`❌ No pude completar la búsqueda: ${texto(error.message, 350)}`);
    }
  }
};
