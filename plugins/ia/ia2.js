import axios from "axios";
import { downloadContentFromMessage } from "../../lib/baileys.js";
import { enviarConBotones, rapido } from "../../lib/botones.js";
import { commands } from "../../pluginLoader.js";

const MAX_HISTORIAL = 10;
const MAX_IMAGEN = 7 * 1024 * 1024;
const MODELO_VISION = process.env.GEMINI_MODEL || "gemini-2.5-flash";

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
  if (!key) throw new Error("Falta GEMINI_API_KEY en las variables del hosting para activar lectura de imágenes.");
  const parts = [];
  for (const item of historial) {
    parts.push({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.text }] });
  }
  const contenido = [{ text: prompt }];
  if (imagen) contenido.push({ inlineData: { mimeType: imagen.mimeType || "image/jpeg", data: imagen.buffer.toString("base64") } });
  parts.push({ role: "user", parts: contenido });
  const res = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_VISION}:generateContent?key=${encodeURIComponent(key)}`,
    { contents: parts, generationConfig: { temperature: 0.75, maxOutputTokens: 1800 } },
    { timeout: 45000, headers: { "Content-Type": "application/json" } }
  );
  const salida = res.data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
  if (!salida) throw new Error("El modelo no devolvió una respuesta.");
  return salida;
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

function detectarAccion(prompt) {
  const t = String(prompt || "").trim();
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
  command: ["ia2", "adoia", "chatia2"],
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

    const accion = detectarAccion(prompt);
    if (accion && !imagenMsg) {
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

      const cuerpo = `✨ *Ado IA 2*\n\n${respuesta.slice(0, 5500)}\n\n_Recuerdo los últimos mensajes de este chat._`;
      await sock.sendMessage(from, { delete: espera.key }).catch(() => {});
      await enviarConBotones(sock, from, {
        texto: cuerpo,
        pie: "Ado-Bot · IA 2",
        cita: m,
        botones: [rapido("Compartir ↗️", "ia2 compartir"), rapido("Escuchar 🔊", "ia2 voz")]
      });
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
    } catch (e) {
      console.error("Error IA 2:", e?.stack || e);
      await sock.sendMessage(from, { text: `⚠️ IA 2: ${e.message}`, edit: espera.key }).catch(() => enviartexto(`⚠️ IA 2: ${e.message}`));
    }
  }
};
