/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import yts from "yt-search";
import { descargarMedia, validarEnlaceDescarga } from "../../lib/descargas.js";
import { reservarCupoDescarga } from "../../lib/descargas-limite.js";

const safeFileName = (name) => String(name || "audio").replace(/[/\\?%*:|"<>]/g, "-").slice(0, 70);
const formatViews = (value) => Number(value || 0).toLocaleString("es");

export default {
  isStaff: true,
  command: ["play", "mp3", "ytmp3", "ytaudio", "playaudio", "audio"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config } = ctx;
    const query = args.join(" ").trim();
    if (!query) return enviartexto(`《✧》 Uso: ${config?.prefix?.[0] || "."}play <nombre o enlace de YouTube>`);

    let cupo = null;
    let infoMessage = null;
    let audioSent = false;
    try {
      let video;
      if (/^https?:\/\//i.test(query)) {
        const url = validarEnlaceDescarga(query);
        if (!/youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(new URL(url).hostname)) {
          throw new Error("Usa un enlace o nombre de YouTube.");
        }
        const result = await yts(url);
        video = result.videos?.[0] || null;
        if (!video) throw new Error("No pude obtener la información de ese video.");
      } else {
        const search = await yts(query);
        video = search.videos?.[0] || null;
        if (!video?.url) throw new Error("No encontré ese contenido en YouTube.");
      }

      cupo = reservarCupoDescarga(ctx, "audio");
      if (!cupo) return;

      const title = video.title || "Audio de YouTube";
      const thumbnail = video.thumbnail ||
        (video.videoId ? `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg` : null);
      if (!thumbnail) throw new Error("YouTube no proporcionó la miniatura del video.");

      const details = [
        `🎬 *${title}*`,
        `👤 Canal: ${video.author?.name || "No disponible"}`,
        `⏱️ Duración: ${video.timestamp || "No disponible"}`,
        `👁️ Reproducciones: ${formatViews(video.views)}`,
        `🔗 ${video.url || query}`,
        cupo.premium ? "💎 Descarga Premium sin límite" : `📥 Descargas de audio hoy: ${cupo.used}/${cupo.limit}`
      ].join("\n");

      const media = await descargarMedia(video.url, "audio");
      infoMessage = await sock.sendMessage(from, {
        image: { url: thumbnail },
        caption: details
      }, { quoted: m });

      await sock.sendMessage(from, {
        audio: media.buffer,
        mimetype: media.mime || "audio/mpeg",
        fileName: `${safeFileName(title)}.mp3`,
        ptt: false
      }, { quoted: m });
      audioSent = true;
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
    } catch (error) {
      if (infoMessage?.key && !audioSent) {
        await sock.sendMessage(from, { delete: infoMessage.key }).catch(() => {});
      }
      cupo?.release();
      const message = `❌ No pude descargar el audio: ${error.message || "Error desconocido"}`;
      await enviartexto(message);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
    }
  }
};
