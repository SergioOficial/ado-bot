import { pedirSeguro } from "../../lib/red-segura.js";
import { generarMusica } from "../../lib/iamusica.js";

function nombreSeguro(value) {
  return String(value || "Ado-Song").replace(/[\\/:*?"<>|\r\n]+/g, "-").slice(0, 80) || "Ado-Song";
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
        `✧ *${BOT_NAME}* ✧\n\nEscribe una descripción para tu canción.\n` +
        `> Ejemplo: *${config.prefix[0]}iamusica* una bachata romántica sobre La Habana al atardecer`
      );
    }

    await sock.sendMessage(from, { react: { text: "🎵", key: m.key } });
    const waitMsg = await sock.sendMessage(
      from,
      { text: `❀ *Creando tu canción con Ado Música...* 🎶\n> _${prompt.slice(0, 500)}_` },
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
        caption: `✨ *${track.title}*\n> 🎤 ${prompt.slice(0, 700)}`,
      }, { quoted: m });
      await sock.sendMessage(from, {
        text: `✅ *¡Canción lista!* 🎶\n> _${track.title}_`,
        edit: waitMsg.key,
      });
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } });
    } catch (error) {
      console.error("Error en iamusica:", error?.stack || error);
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } });
      let detail = String(error?.message || "Error desconocido");
      if (/credits|quota|429/i.test(detail)) detail = "Suno no tiene créditos disponibles o alcanzó el límite temporal.";
      else if (/timeout|timed out/i.test(detail)) detail = "La generación tardó demasiado. Prueba otra vez con una descripción más corta.";
      await sock.sendMessage(from, {
        text: `⚠️ No se pudo crear la canción.\n_${detail.slice(0, 300)}_`,
        edit: waitMsg.key,
      }).catch(() => {});
    }
  },
};
