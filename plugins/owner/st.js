/**
 * Ado-Bot — panel privado de estado para Owners.
 */
import { statfsSync } from "node:fs";

function formatoTiempo(segundos) {
  let s = Math.max(0, Math.floor(Number(segundos) || 0));
  const d = Math.floor(s / 86400);
  s %= 86400;
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  s %= 60;
  const partes = [];
  if (d) partes.push(`${d}d`);
  if (h || d) partes.push(`${h}h`);
  if (m || h || d) partes.push(`${m}m`);
  partes.push(`${s}s`);
  return partes.join(" ");
}
function mb(bytes) { return (Number(bytes || 0) / 1024 / 1024).toFixed(2); }
function obtenerDisco() {
  try {
    const fs = statfsSync(process.cwd());
    const total = Number(fs.blocks) * Number(fs.bsize);
    const libre = Number(fs.bavail) * Number(fs.bsize);
    return `${mb(Math.max(0, total - libre))} MB / ${mb(total)} MB`;
  } catch { return "No disponible"; }
}

export default {
  command: ["st"],
  category: "owner",
  description: "Panel privado de estado y recursos de Ado-Bot.",
  isOwner: true,
  isOwnerSilent: true,
  execute: async (ctx) => {
    const { m, sock, isOwner, enviartexto } = ctx;
    if (isOwner !== true) return;

    const nombre = m?.pushName || sock?.user?.name || "Owner";
    const memoria = process.memoryUsage();
    const uptime = formatoTiempo(process.uptime());
    // Antigüedad del mensaje recibido; no se etiqueta como ping de red.
    let demora = "N/D";
    try {
      const marca = m?.messageTimestamp?.toNumber?.() ?? Number(m?.messageTimestamp);
      if (Number.isFinite(marca) && marca > 0) demora = `${Math.max(0, Date.now() - marca * 1000)} ms`;
    } catch {}

    const texto = [
      "╭━━━〔 ✦ A D O - B O T ✦ 〕━━━╮",
      "┃          PANEL DE CONTROL",
      "┣━━━━━━━━━━━━━━━━━━━━",
      `┃ ❖ Owner: *${nombre}*`,
      "┃ ◈ Rango: *OWNER VERIFICADO*",
      "┣━━━━━━━━━━━━━━━━━━━━",
      `┃ ⚡ Demora del mensaje: ${demora}`,
      `┃ ⏱️ Proceso activo: ${uptime}`,
      "┣━━━━━━━━━━━━━━━━━━━━",
      `┃ 🧠 RAM del proceso: ${mb(memoria.rss)} MB`,
      `┃ 💾 Disco del servidor: ${obtenerDisco()}`,
      "┣━━━━━━━━━━━━━━━━━━━━",
      "┃ Estado: *EN LÍNEA*",
      "╰━━━━━━━━━━━━━━━━━━━━╯",
      "_Ado-Bot • Owner Console_",
    ].join("\\n");
    return enviartexto(texto);
  },
};
