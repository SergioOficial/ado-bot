/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { downloadMediaMessage } from '../../lib/baileys.js';
import pino from 'pino';
import {
  forwardAudioSticker,
  loadAudioSticker,
  extractAudioStickerFromQuoted,
  AUDIO_CACHE_SECONDS,
} from '../stickers/stickeraudio.js';

const CHANNEL_JID = '120363426775955206@newsletter';
const logger = pino({ level: 'silent' });

function getQuotedMessage(m) {
  const context = m?.message?.extendedTextMessage?.contextInfo;
  if (!context?.quotedMessage) return null;
  return {
    key: {
      remoteJid: m.key?.remoteJid,
      id: context.stanzaId,
      participant: context.participant || m.key?.participant,
      fromMe: false,
    },
    message: context.quotedMessage,
    mtype: Object.keys(context.quotedMessage)[0],
    type: Object.keys(context.quotedMessage)[0],
  };
}

function isAnimatedWebp(buffer) {
  return buffer.includes(Buffer.from('ANIM')) || buffer.includes(Buffer.from('ANMF'));
}

function hasAudioHint(q) {
  return Boolean(
    q?.message?.audioStickerMessage ||
    q?.message?.stickerMessage?.audioMessage ||
    q?.message?.stickerMessage?.message?.audioMessage ||
    q?.message?.audioMessage
  );
}

function isQuotedSticker(q) {
  if (!q) return false;
  const type = q.mtype || q.type || '';
  const msg = q.message || {};
  const sticker = msg.stickerMessage || msg.audioStickerMessage?.message?.stickerMessage;
  const mime = String(sticker?.mimetype || msg.mimetype || '').toLowerCase();
  return /webp/.test(mime) || /sticker/i.test(type) || Boolean(sticker);
}

export default {
  command: ['4cs', 'sa', 'saudio', 'stickeraudio'],
  category: 'owner',
  description: 'Envía al canal de stickers el sticker citado, conservando su audio cuando esté disponible.',
  isOwner: true,

  execute: async (ctx) => {
    const { m, sock, from, args = [], PREFIX = '.' } = ctx;
    const q = getQuotedMessage(m);
    const hint = hasAudioHint(q);
    const toHere = args.some((a) => /^(aqui|aquí|here|test)$/i.test(String(a)));

    if (!isQuotedSticker(q) && !hint) {
      return sock.sendMessage(from, {
        text: `《✧》 Responde a un sticker con *${PREFIX}4cs* para enviarlo al canal.\n> Alias: *.sa*, *.saudio* y *.stickeraudio*.\n> Con *${PREFIX}4cs aqui* lo reenvía en este chat para probarlo.`,
      }, { quoted: m });
    }

    const react = async (emoji) => sock.sendMessage(from, {
      react: { text: emoji, key: m.key },
    }).catch(() => {});

    await react('⏳');
    try {
      const target = toHere ? from : CHANNEL_JID;
      const audioSticker = hint ? await extractAudioStickerFromQuoted(q).catch(() => null) : null;

      console.log(
        '[4cs] sticker citado:',
        q?.mtype,
        '| audio detectado:',
        hint,
        '| audio leído:',
        Boolean(audioSticker),
        '| destino:',
        toHere ? 'este chat' : CHANNEL_JID,
      );

      if (hint && !audioSticker) {
        await react('❌');
        return sock.sendMessage(from, {
          text: '《✧》 No pude leer el audio de ese sticker. Puede que WhatsApp ya no lo tenga disponible.',
        }, { quoted: m });
      }

      let withAudio = false;
      let reason = '';

      if (audioSticker) {
        await forwardAudioSticker(
          sock,
          target,
          audioSticker.stickerBuffer,
          audioSticker.isAnimated,
          audioSticker.stored,
        );
        withAudio = true;
      } else {
        const buffer = await downloadMediaMessage(
          { key: q.key, message: q.message },
          'buffer',
          {},
          { logger, reuploadRequest: sock.updateMediaMessage },
        );

        if (!buffer?.length) {
          await react('❌');
          return sock.sendMessage(from, {
            text: '《✧》 No pude descargar el sticker citado.',
          }, { quoted: m });
        }

        const animated = isAnimatedWebp(buffer);
        const stored = await loadAudioSticker(buffer);
        if (stored) {
          await forwardAudioSticker(sock, target, buffer, animated, stored);
          withAudio = true;
        } else {
          await sock.sendMessage(target, { sticker: buffer, isAnimated: animated });
          reason = `No tengo el audio de este sticker. Reenvíalo a este chat y cítalo de nuevo antes de ${AUDIO_CACHE_SECONDS} segundos.`;
        }
      }

      await react('✅');
      return sock.sendMessage(from, {
        text: withAudio
          ? `☘︎ Sticker con audio enviado${toHere ? ' aquí' : ' al canal'} con éxito ☂︎`
          : `☘︎ Sticker enviado${toHere ? ' aquí' : ' al canal'} sin audio ☂︎\n> ${reason}`,
      }, { quoted: m });
    } catch (error) {
      console.error('[4cs] error:', error?.stack || error);
      await react('❌');
      return sock.sendMessage(from, {
        text: `《✧》 Error en *${PREFIX}4cs*: ${error?.message || error}`,
      }, { quoted: m });
    }
  },
};
