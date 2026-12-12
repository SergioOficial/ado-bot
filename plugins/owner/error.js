/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { TEMPORAL } from "../../lib/rutas.js";
import fs from "fs";
import { formatearLog } from "../../lib/log-formato.js";

// 📁 Crear carpeta temporal si no existe
if (!fs.existsSync(TEMPORAL)) fs.mkdirSync(TEMPORAL, { recursive: true });
const logFile = "./tmp/console.log";
const VIVAS = new Map();
const DURACION_MS = 60_000;
const INTERVALO_MS = 5_000;
const MAX_ACTUALIZACIONES = 8;

// 🕵️‍♂️ Interceptar la consola (Solo se ejecuta una vez)
if (!global.__consoleHooked) {
  global.__consoleHooked = true;

  const originalLog = console.log;
  const originalError = console.error;
  const originalWarn = console.warn;

  const writeLog = (type, args) => {
    try {
      const text = args.map(formatearLog).join(" ");
      
      const time = new Date().toLocaleTimeString("es-PE", { timeZone: "America/Lima" });
      fs.appendFileSync(logFile, `[${time}] [${type}] ${text}\n`);
    } catch (e) {
      // Evitar que un error al escribir log rompa el bot
    }
  };

  console.log = (...args) => { writeLog("LOG", args); originalLog(...args); };
  console.error = (...args) => { writeLog("ERROR", args); originalError(...args); };
  console.warn = (...args) => { writeLog("WARN", args); originalWarn(...args); };
}

function recortar(linea) {
  const limpia = String(linea).replace(/\s+/g, " ").trim();
  return limpia.length > 320 ? limpia.slice(0, 317) + "..." : limpia;
}

function leerNuevas(posicion) {
  if (!fs.existsSync(logFile)) return { texto: "", posicion };
  const buf = fs.readFileSync(logFile);
  if (buf.length <= posicion) return { texto: "", posicion };
  // Se corta por bytes: el log lleva emojis y `statSync().size` cuenta bytes,
  // no caracteres. Cortar un string por esa cifra desalinea el texto.
  return { texto: buf.subarray(posicion).toString("utf8"), posicion: buf.length };
}

async function seguirConsola(sock, from, m, enviartexto) {
  if (VIVAS.has(from)) return enviartexto("🔴 La consola en vivo ya está activa en este chat.");
  const posicion = fs.existsSync(logFile) ? fs.statSync(logFile).size : 0;
  const viva = { posicion, fin: Date.now() + DURACION_MS, actualizaciones: 0, timer: null };
  VIVAS.set(from, viva);
  await sock.sendMessage(from, { text: "🔴 *CONSOLA EN VIVO*\n\nDurante 60 segundos enviaré las líneas nuevas (máximo 8 actualizaciones)." }, { quoted: m });
  const paso = async () => {
    if (!VIVAS.has(from)) return;
    if (Date.now() >= viva.fin || viva.actualizaciones >= MAX_ACTUALIZACIONES) {
      clearTimeout(viva.timer);
      VIVAS.delete(from);
      await sock.sendMessage(from, { text: "⏹ *Consola en vivo detenida.*" }).catch(() => {});
      return;
    }
    const { texto, posicion: nueva } = leerNuevas(viva.posicion);
    viva.posicion = nueva;
    const lineas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lineas.length) {
      viva.actualizaciones++;
      await sock.sendMessage(from, { text: "🔴 *CONSOLA EN VIVO*\n\n" + lineas.slice(0, 15).map(recortar).join("\n") }).catch(() => {});
    }
    viva.timer = setTimeout(paso, INTERVALO_MS);
  };
  viva.timer = setTimeout(paso, INTERVALO_MS);
  return null;
}

export default {
  command: ["error", "errors", "logs", "consola", "consolaviva"],
  isOwner: true, // Solo los owners pueden ver los errores
  execute: async (ctx) => {
    const { enviartexto, args, sock, from, m, comando } = ctx;
    const action = args[0]?.toLowerCase();

    if (comando === "consolaviva") return seguirConsola(sock, from, m, enviartexto);

    // 🧹 Limpiar los logs
    if (action === "clear" || action === "limpiar") {
      fs.writeFileSync(logFile, "");
      return enviartexto("🧹 *Logs de la consola borrados con éxito.*");
    }

    // 📄 Leer y enviar los logs
    if (!fs.existsSync(logFile)) {
      return enviartexto("⚠️ No hay logs registrados todavía.");
    }

    let logs = fs.readFileSync(logFile, "utf8");

    if (!logs.trim()) {
      return enviartexto("⚠️ El archivo de logs está vacío.");
    }

    // ✂️ Recortar si es muy largo (límite de WhatsApp ~4000 caracteres)
    if (logs.length > 3500) {
      logs = "... (recortado por longitud)\n" + logs.slice(-3500);
    }

    const texto = `🐛 *ÚLTIMOS LOGS DE LA CONSOLA*\n\n\`\`\`\n${logs}\n\`\`\`\n\n> Usa *${ctx.PREFIX}error clear* para limpiar.`;

    await sock.sendMessage(from, { text: texto }, { quoted: m });
  }
};