/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * .limpiargrupo y .purgeuser.
 *
 * Borran los mensajes recientes que el bot vio (máximo 50 por ejecución para
 * no chocar con el límite de WhatsApp). .purgeuser además expulsa al usuario
 * y le reinicia las advertencias. Nunca tocan a administradores ni dueños.
 */

import { config } from "../../config.js";
import { esAdminMeta, numeroDe, participantes } from "../../lib/grupo.js";
import { mensajesDe, olvidarChat } from "../../lib/mensajes-recientes.js";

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

async function borrar(sock, chat, lista) {
  let intentados = 0;
  for (const entrada of lista.slice(0, 50)) {
    try {
      await sock.sendMessage(chat, {
        delete: {
          remoteJid: chat,
          fromMe: false,
          id: entrada.key.id,
          participant: entrada.key.participant || entrada.sender,
        },
      });
      intentados++;
    } catch {}
  }
  return intentados;
}

export default [
  {
    command: ["limpiargrupo", "limparchat"],
    isAdmin: true,
    category: "admin",
    description: "Borra los mensajes recientes que el bot vio en el grupo.",
    execute: async (ctx) => {
      const { db, from, sock, enviartexto } = ctx;
      const lista = mensajesDe(from);
      if (!lista.length) return enviartexto("🧹 No hay mensajes recientes para borrar.");
      const borrados = await borrar(sock, from, lista);
      olvidarChat(from);
      const c = (db.chats ||= {})[from] ||= {};
      c.mutedUsers = [];
      c.slowmode = 0;
      db.saveDatabase?.();
      return enviartexto(`🧹 *GRUPO LIMPIADO*\n\nMensajes recientes borrados: *${borrados}* (máximo 50 por ejecución).\nSilencios y modo lento reiniciados.`);
    },
  },
  {
    command: ["purgeuser", "purgarusuario", "purge"],
    isAdmin: true,
    category: "admin",
    description: "Expulsa a un usuario y borra sus mensajes recientes.",
    execute: async (ctx) => {
      const { db, from, m, sock, enviartexto } = ctx;
      const target = objetivo(m);
      if (!target) return enviartexto("Menciona o responde al usuario que quieres purgar.");
      if (esDueno(target)) return enviartexto("No puedo purgar a un dueño del bot.");
      let esAdmin = false;
      try { esAdmin = esAdminMeta(await participantes(sock, from), target); } catch {}
      if (esAdmin) return enviartexto("No puedo purgar a un administrador del grupo.");

      const lista = mensajesDe(from, target);
      const borrados = await borrar(sock, from, lista);
      try {
        await sock.groupParticipantsUpdate(from, [target], "remove");
      } catch (e) {
        return enviartexto(`⚠️ No se pudo expulsar al usuario: ${e.message}`);
      }
      const c = (db.chats ||= {})[from] ||= {};
      c.warns ||= {};
      delete c.warns[target];
      db.saveDatabase?.();
      return enviartexto(`🧹 *USUARIO PURGADO*\n\n👤 @${numeroDe(target)}\n🗑️ Mensajes borrados: *${borrados}*\n🚪 Expulsado del grupo.`);
    },
  },
];
