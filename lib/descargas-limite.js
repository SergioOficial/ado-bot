/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */

/**
 * Reserva una descarga diaria por usuario y tipo.
 * Premium (premium=true o premiumExpiresAt vigente) no tiene límite.
 * Devuelve una función para revertir la reserva si la descarga falla.
 */
export function reservarCupoDescarga(ctx, tipo = "audio") {
  const { db, sender, enviartexto, config } = ctx;
  if (!db?.users || !sender) throw new Error("No se pudo identificar al usuario para controlar sus descargas.");
  if (!db.users[sender]) db.users[sender] = {};
  const user = db.users[sender];
  const premium = user.premium === true || Number(user.premiumExpiresAt || 0) > Date.now();
  if (premium) return { premium: true, used: 0, limit: Infinity, release() {} };

  const limit = 20;
  const today = new Date().toISOString().slice(0, 10);
  if (!user.descargasDiarias || typeof user.descargasDiarias !== "object") user.descargasDiarias = {};
  if (user.descargasDiarias.fecha !== today) user.descargasDiarias = { fecha: today, audio: 0, video: 0 };
  const used = Number(user.descargasDiarias[tipo] || 0);
  if (used >= limit) {
    const prefix = config?.prefix?.[0] || ".";
    enviartexto?.(`⛔ Alcanzaste el límite gratuito de *20 descargas de ${tipo} al día*.\n\n💎 Con *Premium* puedes descargar sin límite.\nUsa *${prefix}prem* para conocer los planes.`);
    return null;
  }

  user.descargasDiarias[tipo] = used + 1;
  let active = true;
  const save = () => {
    if (typeof globalThis.saveDatabase === "function") globalThis.saveDatabase();
    else if (typeof db.saveDatabase === "function") db.saveDatabase();
  };
  save();

  return {
    premium: false,
    used: used + 1,
    limit,
    release() {
      if (!active) return;
      active = false;
      user.descargasDiarias[tipo] = Math.max(0, Number(user.descargasDiarias[tipo] || 0) - 1);
      save();
    }
  };
}
