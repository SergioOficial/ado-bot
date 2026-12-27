/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * lib/wa-nodes.js — el envoltorio binario de los mensajes con botones.
 *
 * Un mensaje con botones no se dibuja solo porque el protobuf esté bien:
 * WhatsApp espera unos nodos binarios alrededor, los mismos que emite el
 * cliente oficial. Si faltan, el servidor **acepta** el mensaje y el teléfono
 * lo tira sin pintar nada: ni error, ni aviso. Eso explica la mitad de los «no
 * me salen los botones» que circulan por ahí.
 *
 *   biz → interactive(type=native_flow, v=1) → native_flow(v=9, mixed)
 *   + quality_control
 *   + bot(biz_bot=1)  solo en chats privados
 *
 * Portado tal cual de Shin-MD (`src/lib/wa-nodes.js`), que es donde se
 * verificó que hace falta.
 *
 * 10-nov-2026: el nodo ya no se escribe a mano si la librería trae el suyo.
 * Comparando los dos (ver docs/CLIENTE.md) el nuestro salía sin `decision_id`
 * ni `<decision_source value="df"/>`, que es lo que emite el cliente oficial.
 */

import { getBizBinaryNode, getBizNodeForMessage } from "./baileys.js";

/** ¿Es un chat de una sola persona? WhatsApp ya usa @lid además del viejo. */
export function esPrivado(jid = "") {
  return typeof jid === "string" && (jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid"));
}

/**
 * El nodo `biz` escrito a mano. Es el respaldo: se usa solo si el cliente
 * instalado no expone su propio constructor.
 *
 * ── CAMBIO DEL 17-DIC-2026 ────────────────────────────────────────
 * Baileys (PR #3184, ya en 7.2/7.3) unificó este nodo y **quitó dos
 * cosas**: `<quality_control>` con su `decision_source`, y los atributos
 * `actual_actors`, `host_storage` y `privacy_mode_ts`. WA Web solo pone
 * `quality_control` cuando el destinatario es un negocio alojado por
 * Meta; si lo manda cualquiera, el teléfono muestra «servicio seguro de
 * Meta» y puede descartar la tarjeta.
 *
 * La forma buena de hoy es el nodo **vacío de atributos**:
 *
 *   interactivo  <biz><interactive type="native_flow" v="1">
 *                       <native_flow v="9" name="mixed"/></interactive></biz>
 *   lista        <biz><list type="product_list" v="2"/></biz>
 *
 * Con la forma vieja el servidor acepta el mensaje igual y el cliente no
 * lo pinta: ni error, ni aviso. Eso explica los «no me salen los botones».
 */
export function nodoBizPropio(contenido = null) {
  // Lista desplegable: el servidor busca `<biz><list …>`, no `interactive`.
  if (contenido && typeof contenido === "object" && (contenido.listMessage || contenido?.listMessage?.sections)) {
    return { tag: "biz", attrs: {}, content: [{ tag: "list", attrs: { type: "product_list", v: "2" } }] };
  }
  return {
    tag: "biz",
    attrs: {},
    content: [
      {
        tag: "interactive",
        attrs: { type: "native_flow", v: "1" },
        content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }],
      },
    ],
  };
}

/**
 * Nodos que acompañan a un mensaje interactivo.
 *
 * Si se pasa `contenido` (el mensaje ya armado) y la librería trae su propio
 * `getBizBinaryNode`, se usa **el suyo**: es el que está al día con lo que
 * WhatsApp espera hoy. Escribirlo a mano fue justo lo que nos dejó un nodo
 * incompleto (sin `decision_id` ni `decision_source`).
 *
 * @param {string} jid
 * @param {object} [op]
 * @param {boolean} [op.ai=true] poner el nodo `bot` en privados (la ✨ de IA)
 * @param {object} [op.contenido] mensaje armado, para que lo lea la librería
 * @returns {object[]} para pasar como `additionalNodes` a relayMessage
 */
export function nodosInteractivos(jid, { ai = true, contenido = null } = {}) {
  let biz = null;
  // 7.2+ lo llama `getBizNodeForMessage`; algunos forks, `getBizBinaryNode`.
  const constructor = [getBizNodeForMessage, getBizBinaryNode].find((f) => typeof f === "function");
  if (contenido && constructor) {
    try {
      const suyo = constructor(contenido);
      if (suyo && suyo.tag === "biz") biz = suyo;
    } catch {
      biz = null;
    }
  }
  const nodos = [biz || nodoBizPropio(contenido)];
  if (esPrivado(jid) && ai) nodos.push({ tag: "bot", attrs: { biz_bot: "1" } });
  return nodos;
}

/** Marca que Baileys pone a las encuestas que manda él. */
export function nodosEncuesta() {
  return [{ tag: "meta", attrs: { polltype: "creation" } }];
}

export default { nodosInteractivos, nodosEncuesta, esPrivado };
