/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { pedirSeguro } from "../../lib/red-segura.js";
import { generarMusica } from "../../lib/iamusica.js";

function nombreSeguro(value) {
  return String(value || "Ado-Song").replace(/[\\/:*?"<>|\\r\\n]+/g, "-").slice(0, 80) || "Ado-Song";
}

export default {
  command: ["iam", "iamusica", "suno", "musicai"],
  category: "ia",
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, BOT_NAME, config } = ctx;
    let prompt = (Array.isArray(args) ? args.join(" ") : "").trim();
    if (!prompt) prompt = String(m.quoted?.text || "").trim();
    if (!prompt) {
      return enviartexto(
        `✧ *${BOT_NAME}* ✧\\n\\nEscribe una descripción para tu canción.\\n` +
        `> Ejemplo: *${config.prefix[0]}iamusica* una bachata romántica sobre La Habana al atardecer`
      );
    }

    if (!String(process.env.SUNO_API_KEY || "").trim()) {
      return enviartexto("⚠️ El administrador debe configurar SUNO_API_KEY en el entorno del VPS para activar Ado Música.");
    }

    await sock.sendMessage(from, { react: { text: "🎵", key: m.key } });
    const waitMsg = await sock.sendMessage(
      from,
      { text: `❀ *Creando tu canción con Ado Música...* 🎶\\n> _${prompt.slice(0, 500)}_` },
      { quoted: m }
    );

    try {
      const track = await generarMusica(prompt);
      const audioRes = await pedirSeguro(track.audioUrl, { max: 15 * 1024 * 1024, plazo: 45_000 });
      if (audioRes.estado !== 200) throw new Error(`No se pudo descargar el audio (HTTP ${audioRes.estado}).`);
      await sock.sendMessage(from, {
        audio: audioRes.buffer,
        mimetype: "audio/mpeg",
        fileName: `${nombreSeguro(track.title)}.mp3`,
        caption: `✨ *${track.title}*\\n> 🎤 ${prompt.slice(0, 700)}`,
      }, { quoted: m });
      await sock.sendMessage(from, {
        text: `✅ *¡Canción lista!* 🎶\\n> _${track.title}_`,
        edit: waitMsg.key,
      });
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
    } catch (error) {
      console.error("Error en iamusica:", error?.stack || error);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } });
      const detail = String(error?.message || "Error desconocido");
      let response;
      if (/credits|quota|429/i.test(detail)) {
        response =
          "⚠️ *Suno se quedó sin créditos.*\\n\\n" +
          "Puedes generar esta canción gratis mientras tanto en ACE Music:\\n" +
          "https://acemusic.ai/ace-step/\\n\\n" +
          "1. Inicia sesión y termina la bienvenida.\\n" +
          "2. En Create, selecciona *ACE-Step v1.5 XL*.\\n" +
          "3. En Custom, pega tu letra y escribe el estilo musical.\\n" +
          "4. Genera y descarga el MP3 gratis.\\n\\n" +
          "_Esta alternativa se abre en la web; todavía no tiene una API pública disponible para conectarla automáticamente a Ado-Bot._";
      } else {
        let message = detail;
        if (/timeout|timed out/i.test(message)) message = "La generación tardó demasiado. Prueba otra vez con una descripción más corta.";
        response = `⚠️ No se pudo crear la canción.\\n_${message.slice(0, 300)}_`;
      }
      await sock.sendMessage(from, {
        text: response,
        edit: waitMsg.key,
      }).catch(() => {});
    }
  },
};
