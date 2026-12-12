/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Silencio por usuario y modo lento.
 *
 * Los datos viven en db.chats[chat] (mutedUsers / slowmode), igual que el
 * resto de ajustes del grupo. El evento `messages.upsert` es quien hace
 * cumplir la regla: borra el mensaje del silenciado o del que habla antes de
 * que venza el modo lento. Administradores y dueños quedan fuera.
 */

import { config } from "../../config.js";
import { esAdminMeta, numeroDe, participantes } from "../../lib/grupo.js";

const ultimoLento = new Map();

function chatDe(db, chat) {
  return (db.chats ||= {})[chat] ||= {};
}

function muteados(c) {
  try {
    const lista = JSON.parse(c.mutedUsers || "[]");
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function esDueno(jid) {
  const numero = numeroDe(jid);
  return (config.owners || []).some((o) => {
    const n = typeof o === "string" ? o : o?.number;
    return numeroDe(n) === numero;
  });
}

function objetivo(m) {
  const ctx = m?.message?.extendedTextMessage?.contextInfo;
  return ctx?.mentionedJid?.[0] || ctx?.participant || null;
}

export default [
  {
    command: ["silenciarusuario", "silenciar", "mute"],
    isAdmin: true,
    category: "admin",
    description: "Silencia a un miembro del grupo.",
    execute: async (ctx) => {
      const { db, from, m, sock, enviartexto, PREFIX } = ctx;
      const target = objetivo(m);
      if (!target) return enviartexto(`Menciona o responde al usuario. Ejemplo: *${PREFIX}silenciarusuario @usuario*`);
      if (esDueno(target)) return enviartexto("No puedo silenciar a un dueño del bot.");
      const c = chatDe(db, from);
      const lista = muteados(c).filter((j) => numeroDe(j) !== numeroDe(target));
      lista.push(target);
      c.mutedUsers = lista;
      db.saveDatabase?.();
      return sock.sendMessage(from, { text: `🛡️ Usuario silenciado: @${numeroDe(target)}`, mentions: [target] }, { quoted: m });
    },
  },
  {
    command: ["desilenciarusuario", "desilenciar", "unmute"],
    isAdmin: true,
    category: "admin",
    description: "Quita el silencio a un miembro del grupo.",
    execute: async (ctx) => {
      const { db, from, m, sock, enviartexto } = ctx;
      const target = objetivo(m);
      if (!target) return enviartexto("Menciona o responde al usuario que quieres desilenciar.");
      const c = chatDe(db, from);
      c.mutedUsers = muteados(c).filter((j) => numeroDe(j) !== numeroDe(target));
      db.saveDatabase?.();
      return sock.sendMessage(from, { text: `🔊 Usuario desilenciado: @${numeroDe(target)}`, mentions: [target] }, { quoted: m });
    },
  },
  {
    command: ["slowmode", "modolento"],
    isAdmin: true,
    category: "admin",
    description: "Activa el modo lento: segundos mínimos entre mensajes.",
    execute: async (ctx) => {
      const { db, from, args, enviartexto, PREFIX } = ctx;
      const valor = Number(String(args[0] ?? "").replace(/[^\d]/g, ""));
      const c = chatDe(db, from);
      if (!Number.isInteger(valor) || valor < 0 || valor > 120) {
        return enviartexto(
          `🐢 *Modo lento*\n> Estado actual: *${Number(c.slowmode || 0)}s*\n> Para cambiarlo: *${PREFIX}slowmode 5* (0 para apagar).`
        );
      }
      c.slowmode = valor;
      db.saveDatabase?.();
      return enviartexto(valor === 0 ? "🐢 Modo lento *desactivado*." : `🐢 Modo lento activado: *${valor} segundos* entre mensajes.`);
    },
  },
  {
    event: "messages.upsert",
    onEvent: async (sock, ev) => {
      if (ev?.type !== "notify") return;
      const m = ev.messages?.[0];
      if (!m?.key?.id || m.key?.fromMe) return;
      const chat = m.key?.remoteJid;
      if (!chat?.endsWith("@g.us")) return;
      const db = global.db?.data;
      const c = db?.chats?.[chat];
      if (!c) return;
      const sender = m.key.participant || m.key.participantAlt || m.participant;
      if (!sender || esDueno(sender)) return;

      const silenciado = muteados(c).some((j) => numeroDe(j) === numeroDe(sender));
      const lento = Math.max(0, Number(c.slowmode) || 0);
      if (!silenciado && !lento) return;

      let esAdmin = false;
      try {
        esAdmin = esAdminMeta(await participantes(sock, chat), sender);
      } catch {}
      if (esAdmin) return;

      if (silenciado) {
        await sock.sendMessage(chat, {
          delete: { remoteJid: chat, fromMe: false, id: m.key.id, participant: sender },
        }).catch(() => {});
        return;
      }

      const clave = `${chat}:${sender}`;
      const ahora = Date.now();
      const anterior = Number(ultimoLento.get(clave) || 0);
      if (anterior && ahora - anterior < lento * 1000) {
        await sock.sendMessage(chat, {
          delete: { remoteJid: chat, fromMe: false, id: m.key.id, participant: sender },
        }).catch(() => {});
        return;
      }
      ultimoLento.set(clave, ahora);
    },
  },
];
