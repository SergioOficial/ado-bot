/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE.
 *
 * .jid — muestra el identificador del chat o resuelve un enlace de canal.
 */

function inviteCode(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^\d{5,25}@newsletter$/i.test(raw)) return raw;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!["whatsapp.com", "www.whatsapp.com"].includes(url.hostname.toLowerCase())) return "";
    const match = url.pathname.match(/^\/channel\/([A-Za-z0-9_-]{5,80})\/?$/);
    return match?.[1] || "";
  } catch {
    return "";
  }
}

export default {
  command: ["jid"],
  category: "info",
  description: "Muestra el JID del chat o resuelve el JID de un canal.",
  execute: async (ctx) => {
    const { sock, m, from, args = [], PREFIX = "." } = ctx;
    const supplied = args.join(" ").trim();

    if (supplied) {
      if (/^\d{5,25}@newsletter$/i.test(supplied)) {
        return sock.sendMessage(from, { text: `🪪 *JID del canal*\n\n\`${supplied}\`` }, { quoted: m });
      }
      const code = inviteCode(supplied);
      if (!code) {
        return sock.sendMessage(from, {
          text: `⚠️ Enlace no válido. Usa *${PREFIX}jid* o *${PREFIX}jid https://whatsapp.com/channel/ENLACE*.`,
        }, { quoted: m });
      }
      if (typeof sock.newsletterMetadata !== "function") {
        return sock.sendMessage(from, { text: "⚠️ Este cliente de WhatsApp no permite consultar los datos de canales." }, { quoted: m });
      }
      try {
        const metadata = await sock.newsletterMetadata("invite", code);
        const jid = String(metadata?.id || "");
        if (!/^\d{5,25}@newsletter$/i.test(jid)) throw new Error("WhatsApp no devolvió un JID válido.");
        return sock.sendMessage(from, {
          text: `📢 *Canal encontrado*\n\n│ Nombre: *${metadata.name || "Canal"}*\n│ JID: \`${jid}\`\n╰─`,
        }, { quoted: m });
      } catch (error) {
        return sock.sendMessage(from, { text: `❌ No pude resolver ese canal: ${error?.message || error}` }, { quoted: m });
      }
    }

    const jid = String(m?.key?.remoteJid || from || "");
    if (!jid) return sock.sendMessage(from, { text: "⚠️ No pude identificar este chat." }, { quoted: m });
    const tipo = jid.endsWith("@newsletter") ? "Canal de WhatsApp"
      : jid.endsWith("@g.us") ? "Grupo de WhatsApp"
      : jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid") ? "Chat privado"
      : "Chat";
    return sock.sendMessage(from, {
      text: `🪪 *Identificador del chat*\n\n│ Tipo: *${tipo}*\n│ JID: \`${jid}\`\n╰─\n\n> También puedes usar *${PREFIX}jid enlace-del-canal* para obtener el JID desde su invitación.`,
    }, { quoted: m });
  },
};
