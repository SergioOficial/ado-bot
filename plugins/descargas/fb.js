/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { descargarMedia } from "../../lib/descargas.js";
import { reservarCupoDescarga } from "../../lib/descargas-limite.js";

export default {
  isStaff: true,
  command: ["fb", "facebook", "fbdl"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto } = ctx;
    const url = args[0];
    if (!url) return enviartexto("《✧》 Envíame un enlace público de Facebook.");
    if (!/^https?:\/\/(www\.)?(facebook\.com|fb\.watch|fb\.com)\//i.test(url)) return enviartexto("《✧》 El enlace no parece de Facebook.");

    const wait = await sock.sendMessage(from, { text: "⏳ Descargando Facebook…" }, { quoted: m }).catch(() => null);
    let cupo = null;
    let mediaSent = false;
    try {
      cupo = reservarCupoDescarga(ctx);
      if (!cupo) {
        if (wait?.key) await sock.sendMessage(from, { delete: wait.key }).catch(() => {});
        return;
      }
      const result = await descargarMedia(url, "video");
      await sock.sendMessage(from, { video: result.buffer, caption: "✅ *Facebook descargado*", mimetype: "video/mp4" }, { quoted: m });
      mediaSent = true;
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
      if (wait?.key) await sock.sendMessage(from, { delete: wait.key }).catch(() => {});
    } catch (error) {
      if (!mediaSent) cupo?.release();
      const message = `❌ Facebook: ${error.message}`;
      if (wait?.key) await sock.sendMessage(from, { text: message, edit: wait.key }).catch(() => enviartexto(message));
      else await enviartexto(message);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
    }
  }
};
