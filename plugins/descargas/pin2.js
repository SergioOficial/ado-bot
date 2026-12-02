import axios from "axios";
import sharp from "sharp";

const MAX_IMAGES = 5;
const PAUSE_MS = 900;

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
  // Mantiene exactamente el orden de respaldo del Pinterest original.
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
  } catch (error) {
    console.log("[pin2] CrizZapp no respondió; probando Natsu.");
  }

  try {
    const url = `https://natsu-api.darkcore.xyz/api/pinterest?q=${encodeURIComponent(query)}`;
    const response = await axios.get(url, { timeout: 10000 });
    if (Array.isArray(response.data?.results) && response.data.results.length) {
      return response.data.results;
    }
  } catch (error) {
    console.log("[pin2] Natsu no respondió; probando Siputzx.");
  }

  try {
    const url = `https://api.siputzx.my.id/api/s/pinterest?query=${encodeURIComponent(query)}&type=image`;
    const response = await axios.get(url, { timeout: 12000 });
    if (Array.isArray(response.data?.data)) {
      return response.data.data.map(item => ({
        image: item.image_url || item.url
      }));
    }
  } catch (error) {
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
    .resize({ width: 720, height: 900, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();
}

export default {
  command: ["pin2", "pinterest2"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config, BOT_NAME } = ctx;
    const query = args.join(" ").trim();

    if (!query) {
      return enviartexto(
        "🖼️ *PINTEREST 2 — GALERÍA*\n\n" +
        `Uso: ${config.prefix}pin2 <búsqueda>\n` +
        `Ejemplo: ${config.prefix}pin2 fondos anime\n\n` +
        "Recibirás hasta 5 imágenes en formato de galería."
      );
    }

    await sock.sendMessage(from, { react: { text: "🔎", key: m.key } });

    const isPrivate = from !== m.key.remoteJid;
    const quoted = isPrivate ? null : m;

    try {
      const found = uniqueImages(await getPinterestImages(query));
      if (!found.length) throw new Error("No encontré imágenes para esa búsqueda.");

      // Descarga en paralelo, pero conserva el orden original de la galería.
      const downloaded = await Promise.allSettled(
        found.slice(0, MAX_IMAGES).map(item => imageBuffer(item.image))
      );

      const gallery = downloaded
        .map((result, index) => result.status === "fulfilled"
          ? { buffer: result.value, title: found[index].title }
          : null)
        .filter(Boolean);

      if (!gallery.length) throw new Error("No pude descargar ninguna imagen.");

      await enviartexto(
        "📌 *PINTEREST 2 · GALERÍA*\n" +
        `🔎 ${clean(query, 80)}\n` +
        `🖼️ ${gallery.length} imágenes · Desliza para ver la secuencia » » »`
      );

      for (let index = 0; index < gallery.length; index++) {
        const item = gallery[index];
        const caption =
          `📌 *${clean(query, 55)}*\n` +
          `❮  ${index + 1} / ${gallery.length}  ❯` +
          (item.title ? `\n📝 ${item.title}` : "") +
          (index === gallery.length - 1 ? `\n\n> ${BOT_NAME || "Ado-Bot"}` : "");

        await sock.sendMessage(from, {
          image: item.buffer,
          caption
        }, { quoted: index === 0 ? quoted : null });

        if (index < gallery.length - 1) {
          await new Promise(resolve => setTimeout(resolve, PAUSE_MS));
        }
      }

      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
    } catch (error) {
      console.error("[pin2] Error:", error);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } });
      await enviartexto(`❌ No pude crear la galería: ${clean(error.message, 180)}`);
    }
  }
};
