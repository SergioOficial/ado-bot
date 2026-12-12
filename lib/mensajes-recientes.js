/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Las últimas claves de mensaje vistas por chat, solo en memoria.
 *
 * WhatsApp no permite pedir "todo el historial", pero sí borrar mensajes que
 * el bot acaba de recibir. Este pequeño ring buffer alimenta a .limpiargrupo
 * y .purgeuser sin tocar el disco (pensado para servidores de 1 GB).
 */

const MAXIMO_POR_CHAT = 100;
const recientes = new Map();

export function recordarMensaje(m) {
  const chat = m?.key?.remoteJid;
  if (!chat?.endsWith("@g.us") || m.key?.fromMe || !m.key?.id) return;
  const lista = recientes.get(chat) || [];
  lista.push({ key: m.key, sender: m.key.participant || m.key.participantAlt || m.participant, ts: Date.now() });
  while (lista.length > MAXIMO_POR_CHAT) lista.shift();
  recientes.set(chat, lista);
}

export function mensajesDe(chat, filtro = null) {
  const lista = recientes.get(chat) || [];
  if (!filtro) return lista;
  return lista.filter((x) => String(x.sender || "").split("@")[0].split(":")[0] === String(filtro).split("@")[0].split(":")[0]);
}

export function olvidarChat(chat) {
  return recientes.delete(chat);
}

export function limpiarTodo() {
  recientes.clear();
}
