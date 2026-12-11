/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */

/**
 * Reserva una descarga diaria compartida entre todos los formatos.
 * Los usuarios Free tienen 20 descargas totales al día; Premium no tiene límite.
 * El registro anterior se sustituye al cambiar la fecha, sin crear archivos históricos.
 * Si el envío falla, release() revierte la reserva.
 */
export function reservarCupoDescarga(ctx) {
  const { db, sender, enviartexto, config } = ctx;
  if (!db?.users || !sender) {
    throw new Error("No se pudo identificar al usuario para controlar sus descargas.");
  }

  if (!db.users[sender]) db.users[sender] = {};
  const user = db.users[sender];
  const premium = user.premium === true ||
    Number(user.premiumExpiresAt || 0) > Date.now();

  if (premium) {
    return { premium: true, used: 0, limit: Infinity, release() {} };
  }

  const limit = 20;
  const today = new Date().toISOString().slice(0, 10);
  let record = user.descargasDiarias;

  if (!record || typeof record !== "object" || record.fecha !== today) {
    record = { fecha: today, total: 0 };
    user.descargasDiarias = record;
  } else if (!Number.isFinite(Number(record.total))) {
    // Migra contadores anteriores (audio/video) a un único límite global.
    record.total = Number(record.audio || 0) + Number(record.video || 0);
    delete record.audio;
    delete record.video;
  }

  const used = Math.max(0, Number(record.total || 0));
  if (used >= limit) {
    const prefix = config?.prefix?.[0] || ".";
    enviartexto?.(
      `⛔ Alcanzaste el límite gratuito de *20 descargas al día* (audio, video y otros formatos).

💎 Con *Premium* puedes descargar sin límite.
Usa *${prefix}prem* para conocer los planes.`
    );
    return null;
  }

  record.total = used + 1;
  let active = true;
  const save = () => {
    if (typeof globalThis.saveDatabase === "function") globalThis.saveDatabase();
    else if (typeof db.saveDatabase === "function") db.saveDatabase();
  };
  save();

  return {
    premium: false,
    used: record.total,
    limit,
    release() {
      if (!active) return;
      active = false;
      // No tocar el contador de un día nuevo si la descarga terminó después del cambio de fecha.
      if (user.descargasDiarias === record) {
        record.total = Math.max(0, Number(record.total || 0) - 1);
        save();
      }
    }
  };
}
