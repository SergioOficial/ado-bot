/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * plugins/admin/setprimary.js — elegir qué instancia atiende un grupo.
 *
 * La identidad de un participante puede llegar como LID y su teléfono en
 * phoneNumber. Comparar solo participant.id hacía que los sub-bots
 * legítimos aparecieran como usuarios desconocidos.
 */
import { numerosDeSubSesiones } from "../../lib/rutas.js";

const digitos = (valor) => String(valor ?? "").split("@")[0].split(":")[0].replace(/\D/g, "");

/** Devuelve un teléfono real; los LID no se confunden con números telefónicos. */
function numeroTelefono(valor, jidToNumber) {
  if (!valor || /@lid$/i.test(String(valor))) return "";
  const n = typeof jidToNumber === "function" ? String(jidToNumber(valor) || "").replace(/\D/g, "") : digitos(valor);
  return /^\d{8,15}$/.test(n) ? n : "";
}

function candidatosParticipante(p) {
  return [p?.phoneNumber, p?.id, p?.jid, p?.lid, p?.phone]
    .filter((v) => typeof v === "string" && v.length);
}

export default {
  command: ["setprimary", "primary"],
  execute: async (ctx) => {
    const {
      sock, from, m, isGroup, enviartexto, db, jidToNumber,
      args = [], getActiveSubbots,
    } = ctx;

    if (!isGroup) return enviartexto("⚠️ Este comando solo funciona en grupos.");

    const info = m.message?.extendedTextMessage?.contextInfo
      || m.message?.imageMessage?.contextInfo
      || m.message?.videoMessage?.contextInfo
      || {};
    const mencionado = info.mentionedJid?.[0];
    const citado = info.participant;
    const numeroEscrito = String(args[0] || "").replace(/\D/g, "");
    const objetivoRaw = mencionado || citado || (numeroEscrito ? `${numeroEscrito}@s.whatsapp.net` : "");

    if (!objetivoRaw) {
      return enviartexto("《✧》 Menciona al bot que quieres poner como principal, responde a uno de sus mensajes o escribe su número.");
    }

    let meta;
    try {
      meta = await sock.groupMetadata(from);
    } catch (error) {
      console.error("setprimary: no se pudo leer el grupo:", error?.message || error);
      return enviartexto("⚠️ No pude consultar los participantes del grupo. Inténtalo otra vez.");
    }

    const participantes = Array.isArray(meta?.participants) ? meta.participants : [];
    const objetivoNumRaw = numeroTelefono(objetivoRaw, jidToNumber);

    // Se comparan todos los identificadores del participante, no solo id.
    // Baileys puede entregar id=@lid y phoneNumber=@s.whatsapp.net.
    const participante = participantes.find((p) => {
      const ids = candidatosParticipante(p);
      if (ids.some((id) => id === objetivoRaw)) return true;
      if (!objetivoNumRaw) return false;
      return ids.some((id) => numeroTelefono(id, jidToNumber) === objetivoNumRaw);
    });

    if (!participante) {
      return enviartexto("《✧》 No encuentro esa cuenta entre los participantes de este grupo. Asegúrate de que el bot esté dentro.");
    }

    const numeroObjetivo = candidatosParticipante(participante)
      .map((id) => numeroTelefono(id, jidToNumber))
      .find(Boolean) || objetivoNumRaw;

    if (!numeroObjetivo) {
      return enviartexto("《✧》 WhatsApp no me proporcionó el número real de esa cuenta. Prueba mencionando directamente al bot.");
    }

    // Se admiten sub-bots con sesión guardada y sockets conectados actualmente.
    // Así no depende de que la carpeta se haya leído bien.
    const permitidos = new Set(numerosDeSubSesiones());
    try {
      const activos = typeof getActiveSubbots === "function" ? getActiveSubbots() : null;
      const entradas = activos instanceof Map ? [...activos.keys()] : Array.isArray(activos) ? activos : [];
      for (const entrada of entradas) {
        const n = numeroTelefono(entrada, jidToNumber);
        if (n) permitidos.add(n);
      }
    } catch (error) {
      console.warn("setprimary: no se pudo consultar el gestor de sub-bots:", error?.message || error);
    }

    const numeroPrincipal = numeroTelefono(sock?.user?.id, jidToNumber);
    if (numeroPrincipal) permitidos.add(numeroPrincipal);

    if (!permitidos.has(numeroObjetivo)) {
      return enviartexto(
        `《✧》 Esa cuenta no aparece como instancia de Ado-Bot.\n\n> Detectado: @${numeroObjetivo}\n> Usa .bots para revisar los sub-bots vinculados.`,
      );
    }

    const who = `${numeroObjetivo}@s.whatsapp.net`;
    if (!db.chats[from]) db.chats[from] = {};
    const chat = db.chats[from];

    if (numeroTelefono(chat.primaryBot, jidToNumber) === numeroObjetivo) {
      return sock.sendMessage(from, {
        text: `「✿」 @${numeroObjetivo} ya es el Bot principal del grupo.`,
        mentions: [who],
      }, { quoted: m });
    }

    chat.primaryBot = who;
    await sock.sendMessage(from, {
      text: `ꕥ Se ha establecido a @${numeroObjetivo} como bot primario de este grupo.\n> Ahora todos los comandos de este grupo serán ejecutados por @${numeroObjetivo}.`,
      mentions: [who],
    }, { quoted: m });
  },
};
