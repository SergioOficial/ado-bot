/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 *
 * Akinator ONLINE vía el wrapper `akinator-client` (transporte auto:
 * web con got-scraping —huella TLS de Chrome, porque un fetch pelón
 * rebota con 403 de Cloudflare desde IPs de VPS— y fallback automático
 * a la API móvil si la web es desafiada). Este plugin pone la capa de
 * WhatsApp de ado-bot: partida por chat (TTL 5 min), botones
 * Sí/No/No sé/Probablemente/↩ Rehacer, y respuestas escritas con
 * `.akinator si|no|nose|psi|pno|atras` (ado no tiene hooks `before`:
 * todo llega como argumentos del comando, igual que los taps).
 */
import { enviarConBotones, rapido } from "../../lib/botones.js";

const TIMEOUT_MS = 5 * 60 * 1000;

// 0 Sí · 1 No · 2 No sé · 3 Probablemente sí · 4 Probablemente no
const MAPA_RESPUESTAS = {
  "si": 0, "sí": 0, "s": 0, "yes": 0, "0": 0,
  "no": 1, "n": 1, "1": 1,
  "nose": 2, "no se": 2, "no sé": 2, "ns": 2, "2": 2,
  "psi": 3, "ps": 3, "probablemente": 3, "3": 3,
  "pno": 4, "pn": 4, "probablemente no": 4, "4": 4,
};

const partidas = new Map();
let libCache = null;

async function cargarLib() {
  if (!libCache) libCache = await import("akinator-client");
  return libCache;
}

/** Mensaje para el jugador según el error del wrapper (sin tecnicismos). */
function mensajeError(e) {
  const codigo = String(e?.code || e?.name || "");
  if (codigo.includes("ANTI_BOT") || /403|challenge/i.test(String(e?.message || ""))) {
    const espera = Number(e?.retryAfter);
    const cola = Number.isFinite(espera) && espera > 0 ? ` Reintenta en ~${Math.ceil(espera)} s.` : " Reintenta en unos minutos.";
    return `🛡️ Akinator bloqueó la conexión (anti-bot) desde este servidor.${cola}`;
  }
  if (codigo.includes("MODULE_NOT_FOUND") || /akinator-client|ERR_MODULE_NOT_FOUND/i.test(String(e?.message || "")) || /Cannot find package/i.test(String(e?.message || ""))) {
    return "⚠️ Falta la dependencia de Akinator en esta instalación. Vuelve a instalar el bot (npm install) y prueba otra vez.";
  }
  return `⚠️ Se cortó la conexión con Akinator (${e?.message || "error de red"}). Prueba otra vez con *.akinator*.`;
}

function aplicarResultado(state, r) {
  if (!r || typeof r !== "object") return;
  if (r.question) state.question = String(r.question);
  if (r.progression !== undefined) state.progression = Number(r.progression);
  if (r.step !== undefined) state.step = Number(r.step);
}

function tomarPropuesta(state) {
  const g = state.client.winResult || {};
  state.modo = "adivina";
  state.guess = {
    name: g.name || "¿?",
    desc: g.description || "",
    photo: g.pictureUrl || "",
    pseudo: g.submittedBy || "",
  };
}

async function iniciarPartida(starter) {
  const lib = await cargarLib();
  const client = new lib.AkinatorClient({
    language: lib.Languages.Spanish,
    theme: lib.Themes.Character,
    childMode: true,
  });
  const r = await client.start();
  const state = {
    starter, client,
    question: r?.question || client.question || "",
    progression: r?.progression ?? 0,
    step: r?.step ?? 1,
    historia: 0, modo: "preguntas", guess: null, ko: false, temporizador: null,
  };
  if (r?.won) tomarPropuesta(state);
  return state;
}

async function responder(state, ans) {
  const r = await state.client.answer(ans);
  aplicarResultado(state, r);
  state.historia++;
  if (r?.won) { tomarPropuesta(state); return "adivina"; }
  if (r?.ko) { state.ko = true; return "ko"; }
  return "pregunta";
}

async function retroceder(state) {
  const r = await state.client.back();
  aplicarResultado(state, r);
  if (!r?.question && state.client.question) state.question = state.client.question;
  state.historia = Math.max(0, state.historia - 1);
  state.modo = "preguntas";
  state.guess = null;
}

async function excluir(state) {
  const r = await state.client.continue();
  aplicarResultado(state, r);
  if (r?.won) { tomarPropuesta(state); return "adivina"; }
  if (r?.ko) { state.ko = true; return "ko"; }
  state.modo = "preguntas";
  return "pregunta";
}

async function confirmar(state) {
  try { await state.client.submitWin(); } catch { /* cortesía: que no rompa el chat */ }
}

async function mostrarPregunta(ctx, state) {
  const cuerpo = `🧞 *Akinator* · progreso ${Math.round(Number(state.progression) || 0)}%\n\n*${state.question}*\n\n_Toca un botón o responde con *.akinator si|no|nose|psi|pno|atras*_`;
  try {
    await enviarConBotones(ctx.sock, ctx.from, {
      texto: cuerpo,
      titulo: "🧞 Akinator",
      pie: "Akinator online",
      botones: [
        rapido("✅ Sí", "akinator 0"),
        rapido("❌ No", "akinator 1"),
        rapido("🤔 No sé", "akinator 2"),
        rapido("👍 Probablemente sí", "akinator 3"),
        rapido("👎 Probablemente no", "akinator 4"),
        rapido("↩ Rehacer", "akinator back"),
      ],
      cita: ctx.m,
      hoja: { divisiones: [3], titulo: "Akinator", boton: "Ver respuestas" },
    });
  } catch {
    await ctx.enviartexto(cuerpo);
  }
}

async function mostrarAdivinanza(ctx, state) {
  const g = state.guess;
  const cuerpo = `🎯 *¡Creo que ya lo tengo!*\n\n¿Tu personaje es *${g.name}*${g.desc ? `\n_${g.desc.slice(0, 160)}_` : ""}\n\n_Toca «¡Sí, acertó!» o «No, sigue…»_`;
  try {
    await enviarConBotones(ctx.sock, ctx.from, {
      texto: cuerpo,
      titulo: "🎯 Akinator",
      pie: "¿Acertó?",
      ...(g.photo ? { imagen: g.photo } : {}),
      botones: [
        rapido("🏆 ¡Sí, acertó!", "akinator ok"),
        rapido("🙈 No, sigue…", "akinator no"),
      ],
      cita: ctx.m,
      hoja: { divisiones: [2], titulo: "¿Acertó?", boton: "Ver opciones" },
    });
  } catch {
    await ctx.enviartexto(cuerpo);
  }
}

function rearmarTemporizador(ctx, chatId, state) {
  clearTimeout(state.temporizador);
  state.temporizador = setTimeout(async () => {
    if (partidas.get(chatId) === state) {
      partidas.delete(chatId);
      try { await ctx.enviartexto("⏰ *Akinator:* tiempo agotado, partida cerrada. Usa *.akinator* para otra."); } catch {}
    }
  }, TIMEOUT_MS);
  if (typeof state.temporizador?.unref === "function") state.temporizador.unref();
}

function cerrarPartida(chatId, state) {
  clearTimeout(state?.temporizador);
  partidas.delete(chatId);
}

const esDelJugador = (state, sender) =>
  String(state.starter) === String(sender) ||
  String(state.starter).replace(/\D/g, "") === String(sender || "").replace(/\D/g, "");

async function procesarAccion(ctx, chatId, state, accion) {
  rearmarTemporizador(ctx, chatId, state);
  if (accion === "salir") {
    cerrarPartida(chatId, state);
    await ctx.enviartexto("🚪 *Akinator:* partida cerrada. ¡Hasta la próxima!");
    return true;
  }
  try {
    if (state.modo === "adivina") {
      if (accion === "ok") {
        const nombre = state.guess?.name || "¿?";
        await confirmar(state);
        cerrarPartida(chatId, state);
        await ctx.enviartexto(`🏆 *¡Acertó!* Era *${nombre}*. Akinator siempre gana… casi siempre.`);
        return true;
      }
      if (accion === "no") {
        const r = await excluir(state);
        if (r === "ko") {
          cerrarPartida(chatId, state);
          await ctx.enviartexto("🧞 *Akinator se rinde:* no lo adiviné esta vez. Piensa otro personaje y prueba con *.akinator*.");
          return true;
        }
        if (r === "adivina") await mostrarAdivinanza(ctx, state);
        else await mostrarPregunta(ctx, state);
        return true;
      }
      return false;
    }
    if (accion === "back") {
      if (state.historia <= 0) {
        await ctx.enviartexto("↩ Nada que rehacer: es la primera pregunta.");
        return true;
      }
      await retroceder(state);
      await mostrarPregunta(ctx, state);
      return true;
    }
    const ans = MAPA_RESPUESTAS[accion];
    if (ans === undefined) return false;
    const r = await responder(state, ans);
    if (r === "ko") {
      cerrarPartida(chatId, state);
      await ctx.enviartexto("🧞 *Akinator se rinde:* no pude adivinarlo. Piensa otro personaje y prueba con *.akinator*.");
      return true;
    }
    if (r === "adivina") await mostrarAdivinanza(ctx, state);
    else await mostrarPregunta(ctx, state);
    return true;
  } catch (e) {
    cerrarPartida(chatId, state);
    try { await ctx.enviartexto(mensajeError(e)); } catch {}
    return true;
  }
}

export default {
  command: ["akinator", "akina"],

  execute: async (ctx) => {
    const chatId = ctx.from;
    const starter = ctx.sender || "";
    const accionRaw = String(ctx.args?.[0] || "").toLowerCase().replace(/^:/, "");
    let state = partidas.get(chatId);

    if (!state) {
      if (accionRaw) return ctx.enviartexto("🧞 No hay partida de Akinator en este chat. Empieza una con *.akinator*.");
      try {
        state = await iniciarPartida(starter);
      } catch (e) {
        return ctx.enviartexto(mensajeError(e));
      }
      partidas.set(chatId, state);
      rearmarTemporizador(ctx, chatId, state);
      if (state.modo === "adivina") await mostrarAdivinanza(ctx, state);
      else await mostrarPregunta(ctx, state);
      return;
    }

    if (!esDelJugador(state, starter)) {
      return ctx.enviartexto("🧞 Esa partida la está jugando otra persona en este chat.");
    }
    if (!accionRaw) {
      if (state.modo === "adivina") await mostrarAdivinanza(ctx, state);
      else await mostrarPregunta(ctx, state);
      return;
    }
    let accion = accionRaw;
    if (state.modo === "adivina") {
      if (["ok", "si", "sí", "yes", "0"].includes(accionRaw)) accion = "ok";
      else if (["no", "n", "1"].includes(accionRaw)) accion = "no";
    } else if (accionRaw === "atras" || accionRaw === "atrás") {
      accion = "back";
    }
    const hecho = await procesarAccion(ctx, chatId, state, accion);
    if (!hecho) {
      await ctx.enviartexto("🧞 Usa los botones (Sí/No/No sé/Probablemente) o responde con *.akinator si*, *.akinator no*, *.akinator nose*…");
    }
  },
};

export { MAPA_RESPUESTAS as _MAPA_RESPUESTAS_AKINATOR, mensajeError as _mensajeErrorAkinator };
