/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import yts from "yt-search";
import { descargarMedia, validarEnlaceDescarga } from "../../lib/descargas.js";
import { reservarCupoDescarga } from "../../lib/descargas-limite.js";

const safeFileName = (name) => String(name || "video").replace(/[/\\?%*:|"<>]/g, "-").slice(0, 70);

export default {
  isStaff: true,
  command: ["play2", "ytmp4", "mp4", "ytvideo", "playvideo"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config } = ctx;
    const query = args.join(" ").trim();
    if (!query) return enviartexto(`🎬 Uso: ${config?.prefix?.[0] || "."}play2 <nombre o enlace de YouTube>`);

    const wait = await sock.sendMessage(from, { text: "🔎 Buscando y descargando video…" }, { quoted: m }).catch(() => null);
    let cupo = null;
    let mediaSent = false;
    try {
      let url = query, title = "Video de YouTube";
      if (!/^https?:\/\//i.test(query)) {
        const search = await yts(query);
        const video = search.videos?.[0];
        if (!video?.url) throw new Error("No encontré ese contenido en YouTube.");
        url = video.url;
        title = video.title;
      } else {
        url = validarEnlaceDescarga(query);
        if (!/youtube\.com|youtu\.be/i.test(new URL(url).hostname)) throw new Error("Usa un enlace o nombre de YouTube.");
      }
      cupo = reservarCupoDescarga(ctx);
      if (!cupo) {
        if (wait?.key) await sock.sendMessage(from, { delete: wait.key }).catch(() => {});
        return;
      }
      const result = await descargarMedia(url, "video");
      await sock.sendMessage(from, { video: result.buffer, caption: `🎬 *${title}*`, fileName: `${safeFileName(title)}.mp4`, mimetype: "video/mp4" }, { quoted: m });
      mediaSent = true;
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
      if (wait?.key) await sock.sendMessage(from, { delete: wait.key }).catch(() => {});
    } catch (error) {
      if (!mediaSent) cupo?.release();
      const message = `❌ No pude descargar el video: ${error.message}`;
      if (wait?.key) await sock.sendMessage(from, { text: message, edit: wait.key }).catch(() => enviartexto(message));
      else await enviartexto(message);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
    }
  }
};
