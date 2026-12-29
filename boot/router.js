/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * boot/router.js — de `messages.upsert` a un plugin, con aislamiento de fallos.
 */

import { compuerta } from "../lib/compuerta.js";
import { prefijosDe, modoPrivado } from "../lib/ajustes.js";
import { recordarMensaje } from "../lib/mensajes-recientes.js";

// ═══════════════════════════════════════════════════════════════════
//  Presencia «escribiendo…» ligada a la vida del comando
//
//  El bug del bot «mudo»: el plugin responde llamando a `sendMessage`, la
//  respuesta queda en la cola anti-ban, y si la cola está retenida (tope
//  diario del warm-up, ritmo o reconexión) el mensaje tarda minutos. Mientras
//  tanto el chat se queda sin teclado y sin respuesta: parece que el bot se
//  colgó con el «escribiendo…» encendido y nunca contesta.
//
//  Aquí el teclado se enciende con el comando y sigue vivo (refresco) hasta
//  que la cola ya no tiene trabajo pendiente. Se apaga siempre al final, con
//  techo de tiempo: la presencia nunca queda encendida para siempre.
// ═══════════════════════════════════════════════════════════════════
const PRESENCIA_MS = 8000;
const PRESENCIA_TECHO_MS = 120000;

function presenciaEncendida(jid) {
  if (String(process.env.PRESENCIA || "").toLowerCase() === "off") return null;
  if (typeof jid !== "string" || !jid) return null;
  // Los canales y los estados no tienen «escribiendo»; los grupos sí.
  if (jid.endsWith("@newsletter") || jid.endsWith("@broadcast")) return null;
  return jid;
}

function crearPresencia(sock, jid) {
  if (!presenciaEncendida(jid)) return async () => {};
  if (!sock || typeof sock.sendPresenceUpdate !== "function") return async () => {};
  const teclear = () => {
    try { Promise.resolve(sock.sendPresenceUpdate("composing", jid)).catch(() => {}); } catch {}
  };
  teclear();
  const timer = setInterval(teclear, PRESENCIA_MS);
  timer.unref?.();
  let terminado = false;
  return async (cola) => {
    if (terminado) return;
    terminado = true;
    clearInterval(timer);
    // La respuesta del comando sigue en cola: se acompaña hasta que salga.
    const pendiente = () => {
      try {
        if (!cola) return false;
        // crearCola (lib/antiban.js) expone pausada() y largo().
        if (typeof cola.pausada === "function" && cola.pausada()) return true;
        if (typeof cola.largo === "function" && cola.largo() > 0) return true;
        return false;
      } catch {
        return false;
      }
    };
    const fin = Date.now() + PRESENCIA_TECHO_MS;
    while (pendiente() && Date.now() < fin) {
      teclear();
      await new Promise((r) => setTimeout(r, PRESENCIA_MS));
    }
    try { Promise.resolve(sock.sendPresenceUpdate("paused", jid)).catch(() => {}); } catch {}
  };
}


/**
 * @param {object} deps
 * @param {object}   deps.sock          cliente de WhatsApp (principal o sub-bot)
 * @param {Map}      deps.commands      nombre de comando → plugin
 * @param {object}   deps.config        configuración global
 * @param {function} deps.obtenerDb     () → `global.db.data` (se lee en cada mensaje)
 * @param {function} deps.esOwner       (jid, sock) → boolean
 * @param {function} deps.esAdminGrupo  (sock, chat, jid, esOwner) → Promise<boolean>
 * @param {function} deps.autorReal     (m) → jid de quien escribió de verdad
 * @param {function} [deps.guarda]      () → guarda anti-bucle de este socket
 * @param {function} [deps.enviar]      (jid, contenido, opciones) → Promise (apunta las salidas)
 * @param {object}   [deps.ritmo]       limitador de ritmo entrante
 * @param {object}   [deps.cola]        cola anti-ban, si está encendida
 * @param {object}   [deps.salud]       monitor de salud, si está encendido
 * @param {Set}      [deps.urgentes]    comandos que pasan con prioridad
 * @param {object}   [deps.extras]      ayudas que se le pasan al plugin en el ctx
 * @param {string}   [deps.nombreBot]
 * @param {boolean}  [deps.permitirPropios] Permite que el bot procese sus propios mensajes (Self-bot)
 * @param {function} [deps.registrar]   dónde apuntar los fallos
 * @returns {(ev: object) => Promise<void>}
 */
export function crearRouter(deps) {
  const {
    sock,
    commands,
    config,
    obtenerDb,
    esOwner,
    esAdminGrupo,
    autorReal,
    guarda,
    enviar,
    ritmo,
    cola,
    salud,
    urgentes = new Set(),
    extras = {},
    obtenerKanshi,
    nombreBot = config?.botName || "Bot",
    permitirPropios = false, // 👈 NUEVO: por defecto el bot no se escucha a sí mismo para evitar bucles.
    registrar = (err) => console.error("❌ Router:", err?.stack || err),
  } = deps;

  // Los prefijos se leen en cada mensaje: `.setprefix` los cambia en caliente y
  // el siguiente mensaje ya tiene que entrar por el nuevo.
  const prefijosDeConfig = prefijosDe(null, config);

  const mandarBase =
    enviar ||
    ((jid, contenido, opciones) => Promise.resolve(sock.sendMessage(jid, contenido, opciones)));

  // Las respuestas se envían tal como las construye cada comando.
  // No se añade una felicitación ni una cabecera estacional global.
  const mandar = (jid, contenido, opciones) => mandarBase(jid, contenido, opciones);
  const sockParaPlugins = sock;

  async function atenderMensaje(ev) {
    try {
      if (!ev || ev.type !== "notify") return;
      const mensajes = ev.messages;
      if (!Array.isArray(mensajes) || !mensajes.length) return;

      const m = mensajes[0];
      recordarMensaje(m);

      const db = obtenerDb?.();
      if (!db) {
        console.error("⚠️ Mensaje descartado: la base de datos no está cargada.");
        return;
      }

      const prefijos = prefijosDe(db, config) || prefijosDeConfig;
      const prefijoPrincipal = prefijos[0];

      // 🧠 Ado IA sin prefijo: solo se activa al mencionar "Ado" al inicio
      // o al responder directamente a un mensaje enviado por este bot.
      const mensajeActual = m.message || {};
      const textoNatural = String(
        mensajeActual.conversation ||
        mensajeActual.extendedTextMessage?.text ||
        mensajeActual.imageMessage?.caption ||
        mensajeActual.videoMessage?.caption ||
        mensajeActual.documentMessage?.caption ||
        ""
      ).trim();
      const contextoCitado =
        mensajeActual.extendedTextMessage?.contextInfo ||
        mensajeActual.imageMessage?.contextInfo ||
        mensajeActual.videoMessage?.contextInfo ||
        mensajeActual.documentMessage?.contextInfo ||
        mensajeActual.audioMessage?.contextInfo ||
        {};
      const participanteCitado = String(contextoCitado.participant || contextoCitado.remoteJid || "");
      const idBot = String(sock?.user?.id || sock?.user?.jid || "");
      const respondeAlBot = Boolean(
        contextoCitado.quotedMessage &&
        participanteCitado &&
        idBot &&
        (
          participanteCitado === idBot ||
          numeroDe(participanteCitado) === numeroDe(idBot)
        )
      );
      const empiezaConAdo = /^ado(?:[,:;.!?…-]+|\s+)/i.test(textoNatural);
      const textoParaIa = empiezaConAdo
        ? textoNatural.replace(/^ado(?:[,:;.!?…-]+|\s+)/i, "").trim()
        : textoNatural;
      const activarIaNatural = Boolean(
        textoParaIa &&
        (empiezaConAdo || respondeAlBot) &&
        !textoNatural.startsWith(prefijoPrincipal)
      );

      // 🚪 Primero comandos normales con prefijo; si no hay comando,
      // aceptar únicamente las dos formas explícitas de conversación con Ado.
      const entradaComando = compuerta(m, {
        prefijos,
        conoce: (nombre) => commands?.has?.(nombre) ?? false,
        prefijoBoton: prefijoPrincipal,
        permitirPropios,
      });
      const entrada = entradaComando.pasa
        ? entradaComando
        : activarIaNatural
          ? {
              pasa: true,
              texto: `ia2 ${textoParaIa}`,
              comando: "ia2",
              args: textoParaIa.split(/\s+/).filter(Boolean),
              prefijo: "",
              deBoton: false,
            }
          : entradaComando;
      if (!entrada.pasa) return;

      ritmo?.anotarEntrante?.(m.key?.remoteJid);

      const remoteJid = m.key?.remoteJid;
      if (!remoteJid) return;
      const isGroup = String(remoteJid).endsWith("@g.us");
      const from = remoteJid;
      let sender = autorReal(m) || remoteJid;

      // WhatsApp puede identificar al autor con @lid. Para comprobar Owner y
      // Staff necesitamos resolverlo al JID telefónico que usa config.owners.
      if (/@lid$/i.test(String(sender))) {
        try {
          const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(sender);
          const candidato = typeof pn === "string" ? pn : pn?.jid || pn?.phoneNumber;
          if (candidato && /@(?:s\.whatsapp\.net|c\.us)$/i.test(candidato)) sender = candidato;
        } catch {}
        if (/@lid$/i.test(String(sender)) && isGroup) {
          try {
            const meta = await sock.groupMetadata(from);
            const participante = meta?.participants?.find((p) =>
              [p?.id, p?.lid, p?.jid].some((id) => String(id || "").toLowerCase() === String(sender).toLowerCase())
            );
            const candidato = participante?.phoneNumber || participante?.pn || participante?.jid;
            if (candidato && /@(?:s\.whatsapp\.net|c\.us)$/i.test(candidato)) sender = candidato;
          } catch {}
        }
      }

      // ── Kanshi: filtro silencioso (antes de cualquier comando) ────────
      // No habla con usuarios: si detecta spam/scam, borra y aplica un strike
      // silencioso. Si el motor no está disponible, no bloquea nada.
      try {
        const kanshi = obtenerKanshi?.();
        if (kanshi && textoNatural) {
          await kanshi.filtrarMensaje(sock, {
            chatId: remoteJid,
            senderId: sender,
            texto: textoNatural,
            mensajeCrudo: m,
            esGrupo: isGroup,
            esAdminOPropio: Boolean(m.key?.fromMe) || esOwner(sender, sock),
            grupoHabilitado: db?.chats?.[remoteJid]?.kanshi === true,
          });
        }
      } catch (err) {
        console.log(`⚠️ Kanshi filtro: ${err?.message || err}`);
      }

      // Sufijo «-» en el comando para privado
      let textoLimpio = [entrada.comando, ...entrada.args].join(" ");
      let esPrivado = false;

      if (textoLimpio.length) {
        const primera = textoLimpio.split(/\s+/)[0];
        if (primera.endsWith("-")) {
          esPrivado = true;
          textoLimpio = textoLimpio.replace(/^([^-]+)-/, "$1");
          if (isGroup) await sock.sendMessage(from, { delete: m.key }).catch(() => {});
        }
      }

      const args = textoLimpio.trim().split(/\s+/).filter(Boolean);
      const comando = (args.shift() || "").toLowerCase();
      if (!comando) return;

      // 🔁 Anti-bucle
      const antiBucle = guarda?.();
      if (antiBucle) {
        const veredicto = antiBucle.permite({ chat: from, autor: sender, comando, args }, m);
        if (!veredicto.pasa) {
          console.log(`🔁 [${from}] cortado por anti-bucle: ${veredicto.motivo}`);
          return;
        }
      }

      if (entrada.deBoton) {
        sock.sendMessage(from, { react: { text: "⚡", key: m.key } }).catch(() => {});
      }

      const plugin = commands.get(comando);
      if (!plugin) return;

      // Bloques configurables por grupo: cada categoría se guarda en db.chats.
      // Los comandos de control siempre pasan para poder volver a encenderla.
      const chatActual = db?.chats?.[remoteJid] || {};
      const comandosMascotas = new Set(["adoptar","animal","mascotas","listamascotas","nombrar","acariciar","alimentar","pasear","animaltop","pelear","atacar","cambiar","huir","capturar","petactivo","jugar","entrenar","descansar","banar","cepillar","limpiar","beber","premiar","dormir","despertar","curar","revisar","correr","nadar","buscar","traer","esconder","cantar","bailar","foto","proteger","mimar","cocinar"]);
      let bloquePlugin = String(plugin.carpeta || "").toLowerCase();
      if (bloquePlugin === "economia" || bloquePlugin === "economy") bloquePlugin = "economy";
      if (bloquePlugin === "rpg" && comandosMascotas.has(comando)) bloquePlugin = "mascotas";
      const esControlBloque = plugin.archivo === "bloques" || comando === "gacha" || comando === "togacha";
      if (isGroup && bloquePlugin && chatActual.bloques?.[bloquePlugin] === false && !esControlBloque) {
        return mandar(from, { text: `🔧 El bloque *${bloquePlugin}* está desactivado en este grupo.\n> Un administrador puede activarlo con *${prefijoPrincipal}${bloquePlugin} on*.` }, { quoted: m }).catch(() => {});
      }

      // 🚨 INTERRUPTORES DE GRUPO (Bot apagado)
      if (isGroup && db?.chats?.[remoteJid]?.botApagado) {
        if (comando !== "bot" && comando !== "boton") return;
      }

      // 🚨 BOT PRIMARIO: Reparado
      // Ignoramos el mensaje si el grupo tiene un bot primario y no soy yo.
      // Los comandos de control (setprimary, primary, bot) siempre pasan para poder recuperar el control.
      if (isGroup && !["setprimary", "primary", "bot"].includes(comando)) {
        const primario = db?.chats?.[remoteJid]?.primaryBot;
        if (primario) {
          const numeroYo = numeroDe(sock?.user?.id);
          const numeroPrimario = numeroDe(primario);
          if (numeroYo !== numeroPrimario) {
            console.log(`🤫 [${from}] ignorado: no soy el bot primario (${numeroYo} != ${numeroPrimario})`);
            return; 
          }
        }
      }

      const targetChat = esPrivado ? sender : from;
      const enviartexto = (txt) =>
        mandar(targetChat, { text: txt }, { quoted: esPrivado ? null : m }).catch((err) => {
          console.error(`⚠️ No se pudo contestar en ${targetChat}:`, err?.message || err);
        });

      console.log(`💬 [${from}] ${entrada.texto} ${esPrivado ? "🔒 (Privado)" : ""}`);

      // 🛡️ PERMISOS: Verificamos si es Owner, o si es un Bot autorizado (para que los bots puedan usar comandos)
      const esBotAutorizado = m.key.fromMe || sender.endsWith('@bot') || Boolean(db?.subbots?.[sender]);
      const tienePermisosOwner = esOwner(sender, sock) || esBotAutorizado;
      const tienePermisosStaff = tienePermisosOwner || db?.users?.[sender]?.staff === true;

      // 🔒 Modo privado (`.self on`): el bot solo atiende a su dueño. Se mira
      // antes de gastar nada más, y se va en silencio: contestar «no puedes»
      // convertiría el modo privado en un bot que responde a todo el mundo.
      if (modoPrivado(db) && !tienePermisosOwner) return;

      if (plugin.isOwner && !tienePermisosOwner) {
        if (plugin.isOwnerSilent) return;
        return enviartexto("⚠️ Este comando es exclusivo de los Owners.");
      }

      if (plugin.isStaff && !tienePermisosStaff) {
        return enviartexto("🛡️ Este comando está reservado al Staff de Ado-Bot.");
      }

      if (plugin.isAdmin) {
        if (!isGroup) return enviartexto("⚠️ Este comando solo funciona en grupos.");
        // Pasamos "tienePermisosOwner" a la validación de admin
        const autorizado = await esAdminGrupo(sock, from, sender, tienePermisosOwner);
        if (!autorizado) return enviartexto("⚠️ Solo los administradores pueden usar este comando.");
      }

      const ctx = {
        sock: sockParaPlugins,
        m,
        from: targetChat,
        sender,
        isStaff: tienePermisosStaff,
        isOwner: tienePermisosOwner,
        isGroup,
        args,
        comando,
        texto: textoLimpio,
        enviartexto,
        PREFIX: entrada.prefijo || prefijoPrincipal,
        BOT_NAME: nombreBot,
        config,
        db,
        ...extras,
      };

      // 🔒 Ejecución aislada (con el teclado encendido mientras trabaja)
      const cerrarPresencia = crearPresencia(sock, targetChat);
      try {
        if (urgentes.has(comando) && cola?.conPrioridad) {
          await cola.conPrioridad(() => plugin.execute(ctx));
        } else {
          await plugin.execute(ctx);
        }
      } catch (error) {
        console.error(`❌ Error en #${comando}:`, error?.stack || error);
        salud?.anotarError?.(error);
        await enviartexto(`⚠️ Error en *${comando}*.\n_${error?.message || error}_`);
      } finally {
        await cerrarPresencia(cola);
      }
    } catch (error) {
      registrar(error);
      salud?.anotarError?.(error);
    }
  }

  return async function atender(ev) {
    if (ev?.type !== "notify" || !Array.isArray(ev.messages)) return;
    for (const mensaje of ev.messages) {
      await atenderMensaje({ ...ev, messages: [mensaje] });
    }
  };
}

/** La parte numérica de un jid, sin el dispositivo ni el dominio. */
export function numeroDe(jid) {
  return String(jid || "")
    .split("@")[0]
    .split(":")[0];
}

export default { crearRouter, numeroDe };