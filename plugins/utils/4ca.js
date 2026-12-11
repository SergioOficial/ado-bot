/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE.
 *
 * .4ca — publica música citada en cualquier canal indicado por enlace o JID.
 * Es público: no requiere ser owner ni administrador del grupo de origen.
 */

import { downloadMediaMessage } from "../../lib/baileys.js";
import pino from "pino";

const logger = pino({ level: "silent" });
const MAX_AUDIO_BYTES = 64 * 1024 * 1024;

function unwrap(message) {
  let current = message;
  for (let i = 0; i < 6 && current; i++) {
    const key = Object.keys(current).find((name) =>
      /^(ephemeralMessage|viewOnceMessage|viewOnceMessageV2|viewOnceMessageV2Extension)$/.test(name)
    );
    if (!key) break;
    current = current[key]?.message;
  }
  return current || message;
}

function quotedAudio(m) {
  const context = m?.message?.extendedTextMessage?.contextInfo;
  if (!context?.quotedMessage) return null;
  const message = unwrap(context.quotedMessage);
  for (const type of ["audioMessage", "documentMessage"]) {
    const media = message?.[type];
    if (!media) continue;
    const mime = String(media.mimetype || "").toLowerCase();
    if (type === "audioMessage" || mime.startsWith("audio/")) {
      return {
        key: {
          remoteJid: m.key?.remoteJid,
          id: context.stanzaId,
          participant: context.participant || m.key?.participant,
          fromMe: false,
        },
        message,
        media,
        mimetype: mime || "audio/mpeg",
      };
    }
  }
  return null;
}

function parseTarget(value) {
  const raw = String(value || "").trim();
  if (/^\d{5,25}@newsletter$/i.test(raw)) return { jid: raw };
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!["whatsapp.com", "www.whatsapp.com"].includes(url.hostname.toLowerCase())) return null;
    const match = url.pathname.match(/^\/channel\/([A-Za-z0-9_-]{5,80})\/?$/);
    return match ? { invite: match[1] } : null;
  } catch {
    return null;
  }
}

export default {
  command: ["4ca"],
  category: "utils",
  description: "Publica en un canal la música citada usando su enlace o JID.",
  execute: async (ctx) => {
    const { sock, m, from, args = [], PREFIX = "." } = ctx;
    const quoted = quotedAudio(m);
    if (!quoted) {
      return sock.sendMessage(from, {
        text:
          `🎵 *Publicar música en un canal*\n\n` +
          `1. Responde al audio o archivo de música.\n` +
          `2. Escribe *${PREFIX}4ca enlace-del-canal* o *${PREFIX}4ca 123456789@newsletter*.\n\n` +
          `Ejemplo: *${PREFIX}4ca https://whatsapp.com/channel/XXXXXXXXXXXX*\n` +
          `> Ado-Bot debe ser administrador del canal para poder publicar.\n` +
          `> Comando público: cualquier miembro puede solicitar la publicación.`,
      }, { quoted: m });
    }

    const targetInput = args.join(" ").trim();
    const parsed = parseTarget(targetInput);
    if (!parsed) {
      return sock.sendMessage(from, {
        text: `⚠️ Indica un enlace válido de canal o su JID.\nUso: *${PREFIX}4ca enlace-o-jid*`,
      }, { quoted: m });
    }

    const react = async (emoji) => sock.sendMessage(from, {
      react: { text: emoji, key: m.key },
    }).catch(() => {});

    await react("⏳");
    try {
      let target = parsed.jid;
      if (parsed.invite) {
        if (typeof sock.newsletterMetadata !== "function") {
          throw new Error("Este cliente no permite resolver enlaces de canales.");
        }
        const metadata = await sock.newsletterMetadata("invite", parsed.invite);
        target = String(metadata?.id || "");
      }
      if (!/^\d{5,25}@newsletter$/i.test(target)) {
        throw new Error("No pude obtener el JID de ese canal. Comprueba el enlace.");
      }

      const buffer = await downloadMediaMessage(
        { key: quoted.key, message: quoted.message },
        "buffer",
        {},
        { logger, reuploadRequest: sock.updateMediaMessage },
      );
      if (!buffer?.length) throw new Error("No pude descargar el audio citado.");
      if (buffer.length > MAX_AUDIO_BYTES) throw new Error("La música supera el límite de 64 MB.");

      const mimetype = quoted.mimetype.startsWith("audio/") ? quoted.mimetype : "audio/mpeg";
      await sock.sendMessage(target, {
        audio: buffer,
        mimetype,
        ptt: false,
        fileName: quoted.media.fileName || quoted.media.filename || "musica",
      });

      await react("✅");
      return sock.sendMessage(from, {
        text: `🎶 *Música publicada correctamente.*\n\n│ Canal: \`${target}\`\n│ Formato: *${mimetype}*\n╰─`,
      }, { quoted: m });
    } catch (error) {
      console.error("[4ca] error:", error?.stack || error);
      await react("❌");
      const detail = /admin|permission|not.authorized|forbidden|not allowed/i.test(String(error?.message || ""))
        ? "Ado-Bot no tiene permisos para publicar. Añádelo como administrador del canal y vuelve a intentarlo."
        : `No se pudo publicar: ${error?.message || error}`;
      return sock.sendMessage(from, { text: `❌ *${PREFIX}4ca*\n${detail}` }, { quoted: m });
    }
  },
};
