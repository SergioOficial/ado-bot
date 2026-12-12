/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 *
 * Interruptores de bloques por grupo: .economy on/off, .reacciones on/off, etc.
 * Los cambios los pueden hacer administradores del grupo o Staff de Ado-Bot.
 */
import { esAdmin } from "../../lib/grupo.js";

const BLOQUES = {
  economy: { titulo: "Economía", carpeta: "economia", aliases: ["economia"] },
  gacha: { titulo: "Gacha", carpeta: "gacha" },
  rpg: { titulo: "RPG", carpeta: "rpg" },
  mascotas: { titulo: "Mascotas", carpeta: "rpg" },
  perfil: { titulo: "Perfil", carpeta: "perfil" },
  descargas: { titulo: "Descargas", carpeta: "descargas" },
  stickers: { titulo: "Stickers", carpeta: "stickers" },
  ia: { titulo: "Inteligencia Artificial", carpeta: "ia" },
  fun: { titulo: "Diversión", carpeta: "fun" },
  utils: { titulo: "Utilidades", carpeta: "utils" },
  info: { titulo: "Información", carpeta: "info" },
  reacciones: { titulo: "Reacciones", carpeta: "reacciones" },
  subbots: { titulo: "Sub-bots", carpeta: "subbots" },
  premium: { titulo: "Premium", carpeta: "premium" },
  admin: { titulo: "Administración", carpeta: "admin" }
};

const ESTADOS = { on: true, enable: true, activar: true, off: false, disable: false, desactivar: false };

function bloqueDe(comando) {
  const clave = String(comando || "").toLowerCase();
  if (clave === "economia") return "economy";
  return Object.hasOwn(BLOQUES, clave) ? clave : null;
}

export default {
  command: [
    "bloque", "bloques", "economy", "economia", "reacciones"
  ],
  execute: async (ctx) => {
    const { sock, from, sender, args, comando, enviartexto, db, isGroup, isStaff, PREFIX } = ctx;
    if (!isGroup) return enviartexto("⚠️ Los bloques se configuran dentro de un grupo.");

    const clave = comando === "bloque" || comando === "bloques"
      ? bloqueDe(args[0])
      : bloqueDe(comando);
    if (!clave || !BLOQUES[clave]) {
      return enviartexto(
        "⚙️ *BLOQUES DEL GRUPO*\n\n" +
        Object.entries(BLOQUES).map(([key, item]) => {
          const activo = db?.chats?.[from]?.bloques?.[key] !== false;
          return `• ${item.titulo}: ${activo ? "🟢 ON" : "🔴 OFF"} — ${PREFIX}${key} on/off`;
        }).join("\n") +
        `\n\nTambién puedes usar: ${PREFIX}bloque <bloque> on/off`
      );
    }

    const accion = String(args[comando === "bloque" || comando === "bloques" ? 1 : 0] || "").toLowerCase();
    if (!(accion in ESTADOS)) {
      const activo = db?.chats?.[from]?.bloques?.[clave] !== false;
      return enviartexto(`⚙️ *${BLOQUES[clave].titulo}*\nEstado: *${activo ? "ON 🟢" : "OFF 🔴"}*\n\nActivar: *${PREFIX}${clave} on*\nDesactivar: *${PREFIX}${clave} off*`);
    }

    const autorizado = isStaff === true || await esAdmin(sock, from, sender, false);
    if (!autorizado) return enviartexto("🛡️ Solo administradores del grupo o Staff de Ado-Bot pueden cambiar los bloques.");

    if (!db.chats) db.chats = {};
    if (!db.chats[from]) db.chats[from] = {};
    if (!db.chats[from].bloques) db.chats[from].bloques = {};
    db.chats[from].bloques[clave] = ESTADOS[accion];
    if (clave === "gacha") db.chats[from].gacha = ESTADOS[accion];
    if (typeof globalThis.saveDatabase === "function") globalThis.saveDatabase();

    return enviartexto(
      ESTADOS[accion]
        ? `✅ Bloque *${BLOQUES[clave].titulo}* activado en este grupo.`
        : `🔴 Bloque *${BLOQUES[clave].titulo}* desactivado en este grupo.\n> Se puede reactivar con *${PREFIX}${clave} on*.`
    );
  }
};
