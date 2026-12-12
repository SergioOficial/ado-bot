/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import axios from "axios";
import { descargarMedia, validarEnlaceDescarga } from "../../lib/descargas.js";
import { reservarCupoDescarga } from "../../lib/descargas-limite.js";

const MAX_BYTES = 64 * 1024 * 1024;

function esEnlaceTikTok(value) {
  try {
    const url = new URL(value);
    return ["tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].some(
      (host) => url.hostname === host || url.hostname.endsWith(`. ${host}`.replace(" ", ""))
    );
  } catch {
    return false;
  }
}

function urlDeTikwm(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("TikTok no devolvió el enlace del video.");
  const url = new URL(raw, "https://www.tikwm.com");
  if (url.protocol !== "https:" || !["www.tikwm.com", "tikwm.com"].includes(url.hostname)) {
    throw new Error("El buscador devolvió un enlace de video no válido.");
  }
  return url.href;
}

async function buscarTikTok(terms) {
  const { data } = await axios.post(
    "https://www.tikwm.com/api/feed/search",
    new URLSearchParams({
      keywords: terms,
      count: "1",
      cursor: "0",
      web: "1",
      hd: "1"
    }).toString(),
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
      },
      timeout: 45_000,
      maxContentLength: 3 * 1024 * 1024
    }
  );

  if (Number(data?.code) !== 0) {
    throw new Error(data?.msg || "El buscador de TikTok no está disponible.");
  }

  const video = data?.data?.videos?.[0];
  if (!video) throw new Error(`No encontré videos para: "${terms}".`);

  const mediaUrl = urlDeTikwm(video.play || video.hdplay || video.wmplay);
  return {
    mediaUrl,
    title: String(video.title || "Video de TikTok").trim(),
    author: video.author?.nickname || video.author?.unique_id || "TikTok",
    shareUrl: video.share_url || (video.video_id ? `https://www.tiktok.com/@${video.author?.unique_id || "user"}/video/${video.video_id}` : "")
  };
}

async function descargarResultadoTikTok(mediaUrl) {
  const response = await axios.get(mediaUrl, {
    responseType: "arraybuffer",
    timeout: 120_000,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES
  });
  const buffer = Buffer.from(response.data);
  if (!buffer.length) throw new Error("TikTok devolvió un video vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El video supera el límite de 64 MB.");
  return buffer;
}

export default {
  isStaff: true,
  command: ["tiktok", "tt", "ttdl"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config } = ctx;
    const query = args.join(" ").trim();
    if (!query) return enviartexto(`❌ Uso: ${config?.prefix?.[0] || "."}tt <enlace o palabras para buscar>`);

    const isLink = /^https?:\/\//i.test(query);
    if (isLink && !esEnlaceTikTok(query)) {
      return enviartexto("❌ El enlace no es de TikTok.");
    }

    const wait = await sock.sendMessage(
      from,
      { text: isLink ? "⏳ Descargando TikTok…" : `🔎 Buscando en TikTok: *${query}*…` },
      { quoted: m }
    ).catch(() => null);

    let cupo = null;
    let mediaSent = false;
    try {
      cupo = reservarCupoDescarga(ctx);
      if (!cupo) {
        if (wait?.key) await sock.sendMessage(from, { delete: wait.key }).catch(() => {});
        return;
      }

      let result;
      let title = "Video de TikTok";
      let author = "TikTok";
      let sourceUrl = query;

      if (isLink) {
        const safeUrl = validarEnlaceDescarga(query);
        result = await descargarMedia(safeUrl, "video");
      } else {
        const found = await buscarTikTok(query);
        title = found.title;
        author = found.author;
        sourceUrl = found.shareUrl;
        const buffer = await descargarResultadoTikTok(found.mediaUrl);
        result = { buffer, mime: "video/mp4", fileName: "tiktok.mp4" };
      }

      await sock.sendMessage(from, {
        video: result.buffer,
        mimetype: "video/mp4",
        fileName: "tiktok.mp4",
        caption: isLink
          ? "✅ *TikTok descargado*"
          : `🔎 *Resultado de TikTok*\n🎬 ${title}\n👤 ${author}${sourceUrl ? `\n🔗 ${sourceUrl}` : ""}`
      }, { quoted: m });
      mediaSent = true;
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
      if (wait?.key) await sock.sendMessage(from, { delete: wait.key }).catch(() => {});
    } catch (error) {
      if (!mediaSent) cupo?.release();
      const message = `❌ TikTok: ${error.message || "No se pudo completar la descarga."}`;
      if (wait?.key) {
        await sock.sendMessage(from, { text: message, edit: wait.key }).catch(() => enviartexto(message));
      } else {
        await enviartexto(message);
      }
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
    }
  }
};
