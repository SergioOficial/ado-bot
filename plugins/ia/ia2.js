/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import axios from "axios";
import { downloadContentFromMessage } from "../../lib/baileys.js";
import { enviarConBotones, rapido } from "../../lib/botones.js";
import { commands } from "../../pluginLoader.js";

const MAX_HISTORIAL = 10;
const MAX_IMAGEN = 7 * 1024 * 1024;
const MODELO_VISION = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const MODELO_RESPALDO = "gemini-3.8-flash";
const codigosPendientes = new Map();

function textoDeMensaje(m) {
  const msg = m?.message || {};
  return msg.conversation || msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption || msg.videoMessage?.caption || "";
}

function obtenerImagen(m) {
  const msg = m?.message || {};
  const directa = msg.imageMessage;
  const citada = msg.extendedTextMessage?.contextInfo?.quotedMessage;
  const imagenCitada = citada?.imageMessage ||
    citada?.viewOnceMessage?.message?.imageMessage ||
    citada?.viewOnceMessageV2?.message?.imageMessage;
  return directa || imagenCitada || null;
}

async function bufferDeImagen(imagen) {
  if (!imagen) return null;
  const stream = await downloadContentFromMessage(imagen, "image");
  const partes = [];
  let total = 0;
  for await (const parte of stream) {
    total += parte.length;
    if (total > MAX_IMAGEN) throw new Error("La imagen supera el límite de 7 MB.");
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

async function llamarGemini(prompt, historial = [], imagen = null) {
  const key = String(process.env.GEMINI_API_KEY || "").trim();
  if (!key) throw new Error("Falta GEMINI_API_KEY en las variables del hosting.");
  const contents = historial.map(item => ({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.text }] }));
  const contenido = [{ text: prompt }];
  if (imagen) contenido.push({ inlineData: { mimeType: imagen.mimeType || "image/jpeg", data: imagen.buffer.toString("base64") } });
  contents.push({ role: "user", parts: contenido });
  const modelos = [...new Set([String(process.env.GEMINI_MODEL || "gemini-3.8-flash").trim(), "gemini-3.5-flash-lite", "gemini-3.6-flash"])];
  let ultimoError;
  for (const modelo of modelos) {
    for (let intento = 0; intento < 2; intento++) {
      try {
        const res = await axios.post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
          { contents, generationConfig: { temperature: 0.75, maxOutputTokens: 3000 } },
          { timeout: 60000, headers: { "Content-Type": "application/json", "x-goog-api-key": key } });
        const salida = res.data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
        if (!salida) throw new Error("Gemini no devolvió una respuesta.");
        return salida;
      } catch (error) {
        ultimoError = error;
        const status = error.response?.status;
        const detalle = error.response?.data?.error?.message || error.message;
        const temporal = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
        if (temporal && intento === 0) {
          console.warn(`[IA2] ${modelo} ocupado o limitado (${status}); reintentando en 2 segundos.`);
          await new Promise(resolve => setTimeout(resolve, 2000));
          continue;
        }
        if (status === 404 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
          console.warn(`[IA2] ${modelo} no disponible (${status}); probando siguiente modelo.`);
          break;
        }
        throw new Error(detalle || "Error al conectar con Gemini.");
      }
    }
  }
  const status = ultimoError?.response?.status;
  if (status === 429 || status === 503 || status === 500 || status === 502 || status === 504) {
    throw new Error("Gemini está saturado o alcanzó temporalmente su límite. IA 2 probó varios modelos y reintentó; espera 1-2 minutos y vuelve a escribir. Si ocurre siempre, revisa los límites de tu clave en Google AI Studio.");
  }
  throw new Error(ultimoError?.response?.data?.error?.message || ultimoError?.message || "No hay un modelo Gemini disponible.");
}
function extraerCodigos(texto) {
  const codigos = [];
  const limpio = String(texto || "").replace(/```([^\n`]*)\n([\s\S]*?)```/g, (_todo, lenguaje, contenido) => {
    codigos.push({ lenguaje: String(lenguaje || "texto").trim().slice(0, 20), contenido: String(contenido || "").trim() });
    return `📋 *Código ${codigos.length}* (usa el botón Copiar ${codigos.length})`;
  });
  return { texto: limpio.trim(), codigos };
}
async function responderTexto(prompt, historial) {
  const key = String(process.env.GEMINI_API_KEY || "").trim();
  if (key) return llamarGemini(prompt, historial);
  const contexto = historial.map(x => `${x.role === "user" ? "Usuario" : "Ado"}: ${x.text}`).join("\n");
  const instruccion = `Eres Ado, asistente de Ado-Bot. Responde en el idioma del usuario, con naturalidad y precisión. Usa este contexto reciente:\n${contexto}\n\nUsuario: ${prompt}`;
  for (const url of [
    `https://novita-api.darkcore.xyz/api/ia/gemini?texto=${encodeURIComponent(instruccion)}`,
    `https://text.pollinations.ai/${encodeURIComponent(instruccion)}`
  ]) {
    try {
      const r = await axios.get(url, { timeout: 25000 });
      const d = typeof r.data === "string" ? r.data : r.data?.result || r.data?.texto || r.data?.response || r.data?.data;
      if (typeof d === "string" && d.trim()) return d.trim();
    } catch {}
  }
  throw new Error("Las APIs de IA no respondieron. Inténtalo más tarde.");
}

function detectarAccion(prompt, mensaje = null) {
  const t = String(prompt || "").trim();
  const msg = mensaje?.message || {};
  const citado = msg.extendedTextMessage?.contextInfo?.quotedMessage || {};
  const tieneImagen = Boolean(msg.imageMessage || citado.imageMessage);
  const tieneAudio = Boolean(msg.audioMessage || citado.audioMessage);
  if (/\\b(sticker|pegatina)\\b/i.test(t)) {
    if (tieneImagen) return { comando: "sticker", args: [] };
    if (tieneAudio) return { comando: "asticker", args: [] };
  }
  const url = t.match(/https?:\/\/[^\s]+/i)?.[0];
  if (/\b(busca|buscar|encuentra|muestra|enséñame)\b.*\b(imagen|foto|fotos|imagenes|imágenes)\b/i.test(t)) {
    return { comando: "pinterest", args: [t.replace(/.*?\b(?:imagen|foto|fotos|imagenes|imágenes)\b/i, "").trim() || "anime"] };
  }
  if (/\b(crea|genera|haz|dibuja)\b.*\b(imagen|foto|ilustraci[oó]n|logo|dibujo)\b/i.test(t)) {
    return { comando: "imagen", args: [t.replace(/.*?\b(?:imagen|foto|ilustraci[oó]n|logo|dibujo)\b/i, "").trim() || t] };
  }
  if (url) {
    const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } })();
    if (/youtube\.com|youtu\.be/.test(host)) return { comando: "play2", args: [url] };
    if (/tiktok\.com/.test(host)) return { comando: "tt", args: [url] };
    if (/instagram\.com/.test(host)) return { comando: "ig", args: [url] };
    if (/facebook\.com|fb\.watch/.test(host)) return { comando: "fb", args: [url] };
    if (/twitter\.com|x\.com/.test(host)) return { comando: "twitter", args: [url] };
    if (/mediafire\.com/.test(host)) return { comando: "mf", args: [url] };
    if (/drive\.google\.com/.test(host)) return { comando: "gdrive", args: [url] };
  }
  return null;
}

async function ejecutarAccion(ctx, accion) {
  const plugin = commands.get(accion.comando);
  if (!plugin || typeof plugin.execute !== "function") {
    throw new Error(`No encuentro el comando interno ${accion.comando}; revisa que su plugin esté instalado.`);
  }
  await plugin.execute({ ...ctx, comando: accion.comando, args: accion.args });
}

async function enviarVoz(sock, jid, texto, cita) {
  const frase = String(texto || "").replace(/[*_~`]/g, "").slice(0, 200).trim();
  if (!frase) throw new Error("No hay texto para convertir en voz.");
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(frase)}&tl=es&client=tw-ob`;
  const r = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 25000,
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  const audio = Buffer.from(r.data);
  if (audio.length < 1000) throw new Error("El servicio de voz devolvió un audio vacío o inválido.");
  // Google TTS entrega MP3. No debe marcarse como nota de voz (PTT) OGG/Opus.
  await sock.sendMessage(jid, {
    audio,
    mimetype: "audio/mpeg",
    fileName: `ado-ia2-${Date.now()}.mp3`,
    ptt: false
  }, { quoted: cita });
}

export default {
  command: ["ia", "chatgpt", "geminis", "ai", "ia2", "adoia", "chatia2"],
  category: "ia",
  execute: async (ctx) => {
    const { sock, from, sender, m, args, enviartexto, config } = ctx;
    const orden = String(args?.[0] || "").toLowerCase();
    const clave = `${from}:${sender}`;
    const memoria = ctx.db.ia2 ||= {};
    const historial = Array.isArray(memoria[clave]) ? memoria[clave] : [];

    if (["borrar", "olvidar", "reset"].includes(orden)) {
      delete memoria[clave];
      return enviartexto("🧠 He borrado la memoria de esta conversación.");
    }

    if (orden === "voz") {
      const ultimo = [...historial].reverse().find(x => x.role === "assistant")?.text;
      if (!ultimo) return enviartexto("Todavía no tengo una respuesta para leer en voz alta.");
      try { await enviarVoz(sock, from, ultimo, m); }
      catch (e) { return enviartexto(`No pude crear el audio: ${e.message}`); }
      return;
    }

    if (orden === "copiar") {
      const numero = Number(args?.[1] || 0);
      const lista = codigosPendientes.get(clave) || [];
      const codigo = lista[numero - 1];
      if (!codigo) return enviartexto("No encuentro ese código. Pídele a Ado que lo genere otra vez.");
      return sock.sendMessage(from, { text: codigo }, { quoted: m });
    }

    if (orden === "compartir") {
      const ultimo = [...historial].reverse().find(x => x.role === "assistant")?.text;
      if (!ultimo) return enviartexto("Todavía no hay una respuesta para compartir.");
      return sock.sendMessage(from, { text: ultimo }, { quoted: m });
    }

    const prompt = args.join(" ").trim() || textoDeMensaje(m).trim();
    const imagenMsg = obtenerImagen(m);
    if (!prompt && !imagenMsg) {
      return enviartexto(
        `✧ *Ado IA 2* ✧\n\nHáblame normalmente, envíame una imagen o pega un enlace.\n\n` +
        `• ${config.prefix[0]}ia2 ¿Qué aparece en esta foto?\n• ${config.prefix[0]}ia2 crea una imagen de un gato astronauta\n` +
        `• ${config.prefix[0]}ia2 busca imágenes de paisajes\n• ${config.prefix[0]}ia2 https://...
\n` +
        `Memoria corta por chat. Para borrarla: *${config.prefix[0]}ia2 borrar*.`
      );
    }

    const accion = detectarAccion(prompt, m);
    if (accion && (!imagenMsg || accion.comando === "sticker" || accion.comando === "asticker")) {
      await sock.sendMessage(from, { react: { text: "⚙️", key: m.key } }).catch(() => {});
      return ejecutarAccion(ctx, accion);
    }

    const espera = await sock.sendMessage(from, { text: imagenMsg ? "👁️ *Ado está mirando la imagen...*" : "💭 *Ado está pensando...*" }, { quoted: m });
    try {
      let imagen = null;
      if (imagenMsg) imagen = { buffer: await bufferDeImagen(imagenMsg), mimeType: imagenMsg.mimetype || "image/jpeg" };
      const pregunta = prompt || "Describe detalladamente esta imagen y responde en el idioma del usuario.";
      const respuesta = imagen
        ? await llamarGemini(pregunta, historial, imagen)
        : await responderTexto(pregunta, historial);

      memoria[clave] = [
        ...historial,
        { role: "user", text: pregunta.slice(0, 1800) },
        { role: "assistant", text: respuesta.slice(0, 5000) }
      ].slice(-MAX_HISTORIAL);

      const { texto: respuestaTexto, codigos } = extraerCodigos(respuesta);
      codigosPendientes.set(clave, codigos.map(c => c.contenido));
      const bloques = codigos.map((item, i) => `\n\n📄 *Código ${i + 1} · ${item.lenguaje || "texto"}*\n\`\`\`${item.lenguaje}\n${item.contenido.slice(0, 12000)}\n\`\`\``).join("");
      const cuerpo = `✨ *Ado IA 2*\n\n${respuestaTexto.slice(0, 3500)}${bloques}\n\n_Selecciona el bloque para copiarlo desde WhatsApp. También puedes usar ❒ Copiar para recibirlo sin formato._\n_Recuerdo los últimos mensajes de este chat._`;
      await sock.sendMessage(from, { delete: espera.key }).catch(() => {});
      await enviarConBotones(sock, from, {
        texto: cuerpo.slice(0, 16000),
        pie: "Ado-Bot · IA 2",
        cita: m,
        botones: [rapido("Compartir ↗️", "ia2 compartir"), rapido("Escuchar 🔊", "ia2 voz"), ...codigos.slice(0, 2).map((_, i) => rapido(`❒ Copiar ${i + 1}`, `ia2 copiar ${i + 1}`))]
      });
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
    } catch (e) {
      console.error("Error IA 2:", e?.stack || e);
      await sock.sendMessage(from, { text: `⚠️ IA 2: ${e.message}`, edit: espera.key }).catch(() => enviartexto(`⚠️ IA 2: ${e.message}`));
    }
  }
};
