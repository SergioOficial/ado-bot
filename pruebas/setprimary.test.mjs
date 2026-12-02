/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * pruebas/setprimary.test.mjs — identidad de sub-bots con LID de WhatsApp.
 */
import { igual, esVerdad } from "./ayuda.mjs";
import plugin from "../plugins/admin/setprimary.js";

const GRUPO = "120363000000000000@g.us";
const PRINCIPAL = "5358090650@s.whatsapp.net";
const SUBBOT = "5215512345678@s.whatsapp.net";
const LID_SUBBOT = "123456789012345@lid";

function contexto({ mencionado = LID_SUBBOT, participantes, activos = new Map([[ "5215512345678", {} ]]), args = [] } = {}) {
  const enviados = [];
  const db = { chats: {} };
  const sock = {
    user: { id: PRINCIPAL },
    groupMetadata: async () => ({ participants: participantes || [
      { id: "123456789012345@lid", phoneNumber: SUBBOT },
      { id: PRINCIPAL },
    ] }),
    sendMessage: async (...datos) => { enviados.push(datos); return {}; },
  };
  const m = {
    key: { remoteJid: GRUPO, id: "TEST" },
    message: { extendedTextMessage: { contextInfo: { mentionedJid: mencionado ? [mencionado] : [] } } },
  };
  const avisos = [];
  return {
    enviados, db,
    ctx: {
      sock, from: GRUPO, m, isGroup: true, db, args,
      enviartexto: async (texto) => avisos.push(texto),
      jidToNumber: (jid) => String(jid || "").split("@")[0].split(":")[0],
      getActiveSubbots: () => activos,
    },
    avisos,
  };
}

export const pruebas = [
  ["setprimary reconoce un sub-bot mencionado por LID y guarda su teléfono real", async () => {
    const t = contexto();
    await plugin.execute(t.ctx);
    igual(t.db.chats[GRUPO].primaryBot, SUBBOT, "JID guardado");
    esVerdad(t.enviados.length === 1, "envía confirmación");
    esVerdad(t.enviados[0][1].mentions.includes(SUBBOT), "menciona al sub-bot con su JID telefónico");
    igual(t.avisos.length, 0, "no muestra error");
  }],

  ["setprimary acepta un sub-bot conectado aunque no figure en la carpeta de sesiones", async () => {
    const t = contexto({
      mencionado: SUBBOT,
      activos: new Map([[ "5215512345678@s.whatsapp.net", {} ]]),
      participantes: [{ id: SUBBOT }, { id: PRINCIPAL }],
    });
    await plugin.execute(t.ctx);
    igual(t.db.chats[GRUPO].primaryBot, SUBBOT, "el socket activo cuenta como sub-bot");
    igual(t.avisos.length, 0, "no muestra error");
  }],

  ["setprimary rechaza una cuenta normal del grupo", async () => {
    const t = contexto({
      mencionado: "5215599999999@s.whatsapp.net",
      activos: new Map(),
      participantes: [{ id: "5215599999999@s.whatsapp.net" }, { id: PRINCIPAL }],
    });
    await plugin.execute(t.ctx);
    esVerdad(t.avisos.some((x) => x.includes("no aparece como instancia")), "explica que no es un bot");
    esVerdad(!t.db.chats[GRUPO]?.primaryBot, "no cambia el bot principal");
  }],
];
