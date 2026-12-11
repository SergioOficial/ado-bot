/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 *
 * .4cf — publica archivos citados en un canal de WhatsApp.
 */
import { downloadMediaMessage } from '../../lib/baileys.js';
import pino from 'pino';

const DEFAULT_CHANNEL = '120363425322183138@newsletter';
const logger = pino({ level: 'silent' });

function unwrapMessage(message) {
  let current = message;
  // WhatsApp puede envolver el contenido en ephemeral/viewOnce.
  for (let i = 0; i < 5 && current; i++) {
    const key = Object.keys(current).find((k) =>
      /^(ephemeralMessage|viewOnceMessage|viewOnceMessageV2|viewOnceMessageV2Extension)$/.test(k)
    );
    if (!key) break;
    current = current[key]?.message;
  }
  return current || message;
}

function getQuotedMessage(m) {
  const context = m?.message?.extendedTextMessage?.contextInfo;
  if (!context?.quotedMessage) return null;
  const message = unwrapMessage(context.quotedMessage);
  const type = Object.keys(message || {}).find((key) =>
    ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'].includes(key)
  );
  if (!type) return null;
  return {
    key: {
      remoteJid: m.key?.remoteJid,
      id: context.stanzaId,
      participant: context.participant || m.key?.participant,
      fromMe: false,
    },
    message,
    type,
    media: message[type],
  };
}

function parseOptions(args, from) {
  const tokens = [...args].map((x) => String(x));
  let target = DEFAULT_CHANNEL;
  let caption = '';
  let error = '';

  if (/^(aqui|aquí|here|test)$/i.test(tokens[0] || '')) {
    target = from;
    tokens.shift();
  } else if (/^canal$/i.test(tokens[0] || '')) {
    tokens.shift();
    if (tokens[0] && /^\d+@newsletter$/i.test(tokens[0])) {
      target = tokens.shift();
    } else {
      error = 'Indica el JID del canal: *.4cf canal 123456789@newsletter*.';
    }
  } else if (/^\d+@newsletter$/i.test(tokens[0] || '')) {
    target = tokens.shift();
  }

  const textIndex = tokens.findIndex((x) => /^texto$/i.test(x));
  if (textIndex >= 0) {
    caption = tokens.slice(textIndex + 1).join(' ').trim();
  } else if (tokens.length) {
    error ||= 'No entendí esos argumentos. Usa *texto* para añadir una descripción.';
  }

  return { target, caption, error };
}

function buildPayload(type, media, buffer, caption) {
  const mimetype = media?.mimetype || 'application/octet-stream';
  const fileName = media?.fileName || media?.filename || 'archivo';
  switch (type) {
    case 'imageMessage':
      return { image: buffer, mimetype, ...(caption ? { caption } : {}) };
    case 'videoMessage':
      return { video: buffer, mimetype, ...(caption ? { caption } : {}) };
    case 'audioMessage':
      return { audio: buffer, mimetype, ptt: Boolean(media?.ptt) };
    case 'stickerMessage':
      return { sticker: buffer, isAnimated: false };
    case 'documentMessage':
      return {
        document: buffer,
        mimetype,
        fileName,
        ...(caption ? { caption } : {}),
      };
    default:
      return null;
  }
}

export default {
  command: ['4cf'],
  category: 'owner',
  description: 'Publica en un canal el archivo multimedia citado.',
  isOwner: true,

  execute: async (ctx) => {
    const { m, sock, from, args = [], PREFIX = '.' } = ctx;
    const quoted = getQuotedMessage(m);

    if (!quoted) {
      return sock.sendMessage(from, {
        text:
          '《✧》 Responde a una imagen, vídeo, audio, documento o sticker con *' + PREFIX + '4cf*.\n' +
          '> *.4cf*: publica en el canal predeterminado.\n' +
          '> *.4cf aqui*: publica en este chat.\n' +
          '> *.4cf canal 123456789@newsletter*: publica en otro canal.\n' +
          '> Añade *texto descripción* para incluir un pie en imágenes, vídeos o documentos.',
      }, { quoted: m });
    }

    const { target, caption, error } = parseOptions(args, from);
    if (error) {
      return sock.sendMessage(from, { text: '《✧》 ' + error }, { quoted: m });
    }

    const react = async (emoji) => sock.sendMessage(from, {
      react: { text: emoji, key: m.key },
    }).catch(() => {});

    await react('⏳');
    try {
      const buffer = await downloadMediaMessage(
        { key: quoted.key, message: quoted.message },
        'buffer',
        {},
        { logger, reuploadRequest: sock.updateMediaMessage },
      );

      if (!buffer?.length) {
        await react('❌');
        return sock.sendMessage(from, {
          text: '《✧》 No pude descargar el archivo citado. Prueba reenviándolo y citándolo otra vez.',
        }, { quoted: m });
      }

      const payload = buildPayload(quoted.type, quoted.media, buffer, caption);
      if (!payload) {
        await react('❌');
        return sock.sendMessage(from, {
          text: '《✧》 Este tipo de archivo todavía no es compatible con .4cf.',
        }, { quoted: m });
      }

      await sock.sendMessage(target, payload);
      await react('✅');
      return sock.sendMessage(from, {
        text: '☘︎ *Archivo publicado correctamente.*\n' +
          '> Tipo: ' + quoted.type.replace('Message', '') + '\n' +
          '> Destino: ' + (target === from ? 'este chat' : target) + '\n' +
          '> Descripción: ' + (caption ? 'añadida' : 'sin descripción'),
      }, { quoted: m });
    } catch (error) {
      console.error('[4cf] error:', error?.stack || error);
      await react('❌');
      return sock.sendMessage(from, {
        text: '《✧》 Error en *' + PREFIX + '4cf*: ' + (error?.message || error),
      }, { quoted: m });
    }
  },
};
