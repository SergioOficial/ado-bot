/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import axios from "axios";
import { Sticker } from "wa-sticker-formatter";

export default {
  command: ["emojimix", "mixemoji"],
  category: "stickers",
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config } = ctx;
    const entrada = (Array.isArray(args) ? args.join(" ") : "").trim().replace(/\+/g, " ");
    const emojis = entrada.split(/\s+/u).filter(Boolean).slice(0, 2);
    if (emojis.length < 2) {
      return enviartexto(`《✧》 *Emoji Mix*\n\nEscribe dos emojis separados por espacio o +.\nEjemplo: ${config.prefix[0]}emojimix 😎+😂`);
    }

    try {
      await sock.sendMessage(from, { react: { text: "🧪", key: m.key } }).catch(() => {});
      const url = `https://emojik.vercel.app/s/${encodeURIComponent(emojis[0])}_${encodeURIComponent(emojis[1])}?size=512`;
      const response = await axios.get(url, {
        responseType: "arraybuffer",
        timeout: 25000,
        headers: { "User-Agent": "Ado-Bot" }
      });
      const image = Buffer.from(response.data);
      if (!image.length || image.length > 5 * 1024 * 1024) throw new Error("La imagen recibida no es válida.");
      const sticker = new Sticker(image, {
        pack: config.botName || "Ado-Bot",
        author: config.ownerName || "Ado",
        type: "full",
        quality: 85
      });
      await sock.sendMessage(from, { sticker: await sticker.toBuffer() }, { quoted: m });
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
    } catch (error) {
      const detalle = error.response?.status === 404
        ? "No existe esa combinación en Emoji Kitchen. Prueba con otros emojis."
        : `No pude crear la mezcla: ${error.message}`;
      await enviartexto(`⚠️ ${detalle}`);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
    }
  }
};
