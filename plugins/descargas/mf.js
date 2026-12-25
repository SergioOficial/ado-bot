/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import path from 'node:path';
import { lookup } from 'mime-types';
import * as cheerio from 'cheerio';
import { pedirSeguro, validarURL } from '../../lib/red-segura.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
// 400 MiB: límite ampliado. El alojamiento debe tener RAM y tiempo suficientes.
const MAX_ARCHIVO = 400 * 1024 * 1024;

export function esDeMediafire(destino) {
  if (!/^https?:$/.test(destino.protocol)) return false;
  const host = destino.hostname.toLowerCase();
  return host === 'mediafire.com' || host.endsWith('.mediafire.com');
}

async function descargarDeMediafire(enlace) {
  let actual = enlace;
  for (let salto = 0; salto < 3; salto++) {
    const destino = await validarURL(actual);
    if (!esDeMediafire(destino)) {
      throw new Error(`la descarga apunta a ${destino.hostname}, que no es Mediafire.`);
    }
    const res = await pedirSeguro(destino.href, {
      max: MAX_ARCHIVO,
      plazo: 600_000,
      permitirRedireccion: true,
      headers: { 'User-Agent': UA }
    });
    if (res.estado >= 300 && res.estado < 400) {
      if (!res.ubicacion) throw new Error('Mediafire redirigió a ninguna parte.');
      actual = new URL(res.ubicacion, destino).href;
      continue;
    }
    if (res.estado < 200 || res.estado >= 300) throw new Error(`Mediafire respondió ${res.estado}.`);
    return { buffer: res.buffer, tipo: res.tipo };
  }
  throw new Error('Demasiadas redirecciones; pásame el enlace de MediaFire otra vez.');
}

export default {
  // Disponible para usuarios; solo descarga archivos que el usuario tenga
  // derecho a descargar y compartir. El límite máximo es de 400 MiB; el envío también depende de la memoria y conexión del servidor.
  isStaff: false,
  command: ['mediafire', 'mf'],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto } = ctx;
    const url = (args[0] || '').trim();
    if (!url) return enviartexto(
      '《✧》 Envía un enlace de MediaFire.\n' +
      'Ejemplo: .mf https://www.mediafire.com/file/...\n' +
      'Solo descarga y comparte archivos propios, autorizados o de dominio público.'
    );

    try {
      const destino = await validarURL(url);
      if (!esDeMediafire(destino)) return enviartexto('《✧》 Ese enlace no es de MediaFire.');
      const { buffer: html } = await pedirSeguro(destino.href, {
        max: 2 * 1024 * 1024,
        headers: { 'User-Agent': UA }
      });
      const $ = cheerio.load(html.toString('utf8'));
      const downloadLink = $('#downloadButton').attr('href');
      if (!downloadLink) throw new Error('Enlace de descarga no encontrado.');

      const filename = path.basename($('.intro .filename').text().trim() || 'archivo');
      const ext = path.extname(filename).toLowerCase();
      const tipoDeclarado = lookup(ext) || 'application/octet-stream';
      const { buffer: archivo, tipo: tipoReal } = await descargarDeMediafire(
        new URL(downloadLink, destino).href
      );
      const mimetype = tipoReal || tipoDeclarado;
      const peso = (archivo.length / 1048576).toFixed(2);
      const info = `✰ ᩧ　𓈒　ׄ　𝖬𝖾𝖽𝗂𝖺𝖥𝗂𝗋𝖾　ׅ　✿\n\n` +
        `ׄ ﹙ׅ✿﹚ּ *Nombre* › ${filename}\n` +
        `ׄ ﹙ׅ✿﹚ּ *Tipo* › ${mimetype}\n` +
        `ׄ ﹙ׅ✿﹚ּ *Peso* › ${peso} MB`;

      await sock.sendMessage(from, { text: info }, { quoted: m });
      // Los MP4 compatibles se entregan como vídeo reproducible en WhatsApp.
      // Los demás formatos conservan el envío como documento.
      if (ext === '.mp4' || mimetype.toLowerCase().split(';')[0] === 'video/mp4') {
        await sock.sendMessage(from, {
          video: archivo,
          mimetype: 'video/mp4',
          fileName: filename,
          caption: '🎬 ' + filename
        }, { quoted: m });
      } else {
        await sock.sendMessage(from, {
          document: archivo,
          mimetype,
          fileName: filename
        }, { quoted: m });
      }
    } catch (e) {
      await enviartexto(`《✧》 ${e?.message || 'No se pudo descargar el archivo.'}`);
    }
  }
};
