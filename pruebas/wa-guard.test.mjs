/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * pruebas/wa-guard.test.mjs — el guardián de compatibilidad, medido.
 *
 * Cubre lo que promete lib/wa-guard.js: degrada los tipos que los
 * clientes viejos no pintan, repara las tarjetas interactivas y deja
 * intacto lo normal (sin mutar lo que le entra).
 */
import { igual, esVerdad } from "./ayuda.mjs";
import {
  normalizarContenido,
  tiposRiesgososEn,
  textoDeRescate,
  repararInteractivo,
  asegurarContexto,
  instalarGuardia,
  estadoGuardia,
} from "../lib/wa-guard.js";

export const pruebas = [
  ["degrada un tipo riesgoso a texto con el contenido de rescate", () => {
    const contenido = { eventMessage: { name: "Cena", description: "A las 8", startTime: 1765400000 } };
    const { content, degradado } = normalizarContenido(contenido);
    igual(degradado, "eventMessage", "qué tipo se degradó");
    esVerdad(typeof content.text === "string", "el rescate debe ser texto");
    esVerdad(/Cena/.test(content.text), "el rescate conserva el nombre del evento");
    igual(content.eventMessage, undefined, "el tipo riesgoso ya no sale");
  }],

  ["los tipos permitidos a mano NO se degradan", () => {
    const contenido = { eventMessage: { name: "Cena" } };
    const { content, degradado } = normalizarContenido(contenido, { permitidos: new Set(["eventMessage"]) });
    igual(degradado, null, "no debe degradar");
    igual(content, contenido, "sale igual");
  }],

  ["un mensaje normal sale idéntico (copia, no mutación)", () => {
    const original = { conversation: "hola" };
    const { content, degradado } = normalizarContenido(original);
    igual(degradado, null, "nada que degradar");
    igual(content, original, "mismo contenido");
    esVerdad(content !== original, "debe ser copia: el llamador no debe ver mutaciones");
  }],

  ["WA_SAFE_MODE=0 desactiva el guardián", () => {
    const anterior = process.env.WA_SAFE_MODE;
    process.env.WA_SAFE_MODE = "0";
    try {
      const contenido = { albumMessage: { messages: [] } };
      const { content, degradado } = normalizarContenido(contenido);
      igual(degradado, null, "apagado = sin degradación");
      igual(content, contenido, "pasa tal cual");
    } finally {
      if (anterior === undefined) delete process.env.WA_SAFE_MODE;
      else process.env.WA_SAFE_MODE = anterior;
    }
  }],

  ["tiposRiesgososEn detecta dentro de envoltorios viewOnce", () => {
    const contenido = { viewOnceMessage: { message: { buttonsMessage: { contentText: "x" } } } };
    igual(tiposRiesgososEn(contenido).join(","), "buttonsMessage", "el tipo real, no el envoltorio");
    esVerdad(/x/.test(textoDeRescate(contenido)), "el rescate baja hasta el texto");
  }],

  ["repararInteractivo completa messageVersion y desmiente cabeceras vacías", () => {
    const reparado = repararInteractivo({
      nativeFlowMessage: {
        buttons: [
          { name: "cta_url", buttonParamsJson: '{"display_text":"Ir"}' },
          { name: "sin-params" },
          { buttonParamsJson: "{}" },
        ],
      },
      header: { hasMediaAttachment: true },
    });
    igual(reparado.nativeFlowMessage.messageVersion, 1, "sin messageVersion el cliente tira los botones");
    igual(reparado.header.hasMediaAttachment, false, "sin media declarada no debe mentir");
    igual(reparado.nativeFlowMessage.buttons.length, 2, "el sin name queda fuera, el sin params se completa");
    igual(reparado.nativeFlowMessage.buttons[1].buttonParamsJson, "{}", "params completados");
  }],

  ["asegurarContexto añade messageSecret a interactivos y encuestas", () => {
    const msg = asegurarContexto({ interactiveMessage: {} });
    esVerdad(msg.messageContextInfo?.messageSecret instanceof Uint8Array, "messageSecret presente");
    igual(asegurarContexto({ conversation: "x" }).messageContextInfo, undefined, "texto plano: nada que asegurar");
  }],

  ["instalarGuardia es idempotente y normaliza antes de enviar", async () => {
    const llamadas = [];
    const sock = {
      sendMessage: async (jid, content) => {
        llamadas.push({ jid, content });
        return { key: { id: "1" } };
      },
    };
    esVerdad(instalarGuardia(sock) === sock, "devuelve el mismo sock");
    esVerdad(instalarGuardia(sock) === sock, "segunda llamada no reenvuelve");

    await sock.sendMessage("x@s.whatsapp.net", { albumMessage: { messages: [] } });
    igual(llamadas.length, 1, "un envío");
    esVerdad(typeof llamadas[0].content.text === "string", "el álbum sale como texto");
    igual(llamadas[0].content.albumMessage, undefined, "sin tipo riesgoso");
  }],

  ["estadoGuardia refleja lo degradado", () => {
    const antes = estadoGuardia().degradados.eventMessage || 0;
    normalizarContenido({ eventMessage: { name: "x" } });
    esVerdad((estadoGuardia().degradados.eventMessage || 0) > antes, "el contador sube");
    esVerdad(typeof estadoGuardia().modoSeguro, "boolean", "modoSeguro siempre informado");
  }],
];
