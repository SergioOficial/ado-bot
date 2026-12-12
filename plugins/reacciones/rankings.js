/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Rankings de humor: #gay, #feo y los #rank*.
 *
 * El porcentaje es estable por usuario y día (hash), para que no cambie cada
 * vez que alguien repite el comando. No son datos reales: es un juego de grupo.
 */

import { numeroDe } from "../../lib/grupo.js";

const RANKS = [
  ["rankbromistas", "RANKING BROMISTAS", "😂", "bromista"],
  ["rankgay", "RANKING GAY", "🌈", "gay"],
  ["ranklindo", "RANKING LINDO", "🌸", "lindo"],
  ["rankcornudos", "RANKING CORNUDOS", "🐂", "cornudo"],
  ["ranknazis", "RANKING NAZIS", "⚔️", "nazi"],
  ["rankotaku", "RANKING OTAKU", "🎌", "otaku"],
  ["ranklesbianas", "RANKING LESBIANAS", "🏳️‍🌈", "lesbiana"],
  ["rankinfieles", "RANKING INFIELES", "💔", "infiel"],
  ["rankfieles", "RANKING FIELES", "💍", "fiel"],
  ["ranktherian", "RANKING THERIAN", "🐾", "therian"],
];

function hash(texto) {
  let h = 2166136261;
  for (const ch of String(texto)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function porcentaje(semilla) {
  return 1 + (hash(semilla) % 100);
}

function dia() {
  return new Date().toISOString().slice(0, 10);
}

function objetivo(m, sender) {
  const ctx = m?.message?.extendedTextMessage?.contextInfo;
  return ctx?.mentionedJid?.[0] || ctx?.participant || sender;
}

function nombreDe(jid, db) {
  const usuario = db?.users?.[jid] || db?.users?.[numeroDe(jid) + "@s.whatsapp.net"];
  return usuario?.name || usuario?.nombre || "@" + numeroDe(jid);
}

const individuales = [
  ["gay", "GAY", "🌈", (v) => (v >= 80 ? "No hay duda, salió del armario por la ventana." : v >= 50 ? "Más del lado arcoíris que del promedio." : "Hoy está neutro, pero quién sabe.")],
  ["feo", "FEO", "🪞", (v) => (v >= 80 ? "El espejo pidió vacaciones." : v >= 50 ? "La belleza es subjetiva, pero esto apunta alto." : "Está dentro del rango humano normal.")],
];

export default [
  ...individuales.map(([nombre, titulo, emoji, comentario]) => ({
    command: [nombre],
    category: "reacciones",
    description: `Calcula el porcentaje de ${titulo.toLowerCase()} de alguien.`,
    execute: async (ctx) => {
      const { sock, m, from, sender, db } = ctx;
      const target = objetivo(m, sender);
      const valor = porcentaje(`${dia()}:${nombre}:${target}`);
      await sock.sendMessage(
        from,
        {
          text: `${emoji} *${titulo}*\n\n@${numeroDe(target)} es *${valor}%* ${titulo.toLowerCase()}.\n> ${comentario(valor)}`,
          mentions: [target],
        },
        { quoted: m }
      );
    },
  })),
  ...RANKS.map(([nombre, titulo, emoji, tema]) => ({
    command: [nombre],
    category: "reacciones",
    description: `Ranking de humor: ${titulo.toLowerCase()}.`,
    execute: async (ctx) => {
      const { sock, m, from, db, enviartexto, isGroup } = ctx;
      if (!isGroup) return enviartexto("Este ranking solo funciona en grupos.");
      let meta;
      try { meta = await sock.groupMetadata(from); } catch {}
      const participantes = (meta?.participants || []).map((p) => p.id || p.lid).filter(Boolean);
      if (participantes.length < 2) return enviartexto("Necesito al menos dos miembros para armar el ranking.");
      const elegidos = participantes.sort(() => Math.random() - 0.5).slice(0, 5);
      const filas = elegidos.map((jid) => ({
        jid,
        nombre: nombreDe(jid, db),
        valor: porcentaje(`${dia()}:${tema}:${jid}`),
      })).sort((a, b) => b.valor - a.valor);
      const medallas = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];
      const cuerpo = filas.map((f, i) => `${medallas[i] || "▫️"} ${f.nombre} — *${f.valor}%*`).join("\n");
      await sock.sendMessage(
        from,
        {
          text: `${emoji} *${titulo}* ${emoji}\n\n${cuerpo}\n\n> _Ranking de humor, sin datos reales._`,
          mentions: filas.map((f) => f.jid),
        },
        { quoted: m }
      );
    },
  })),
];
