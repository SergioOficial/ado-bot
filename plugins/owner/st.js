/**
 * Ado-Bot — ficha de estado.
 * Muestra rango, latencia, tiempo activo y uso de recursos.
 */
import { statfsSync } from "node:fs";

function formatoTiempo(segundos) {
  let s = Math.max(0, Math.floor(Number(segundos) || 0));
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  const partes = [];
  if (d) partes.push(`${d}d`);
  if (h || d) partes.push(`${h}h`);
  if (m || h || d) partes.push(`${m}m`);
  partes.push(`${s}s`);
  return partes.join(" ");
}

function mb(bytes) {
  return (bytes / 1024 / 1024).toFixed(2);
}

function obtenerAlmacenamiento() {
  try {
    const fs = statfsSync(process.cwd());
    const total = Number(fs.blocks) * Number(fs.bsize);
    const libre = Number(fs.bavail) * Number(fs.bsize);
    return `${mb(total - libre)} MB / ${mb(total)} MB`;
  } catch {
    return "No disponible";
  }
}

export default {
  command: ["st"],
  description: "Muestra el estado y los recursos de Ado-Bot.",
  execute: async (ctx) => {
    const { m, sock, isOwner, isStaff, enviartexto } = ctx;
    const nombre = m?.pushName || sock?.user?.name || "Usuario";
    const rango = isOwner ? "Owner" : isStaff ? "Staff" : "Usuario";

    let ping = "N/D";
    try {
      const marca = m?.messageTimestamp?.toNumber?.() ?? Number(m?.messageTimestamp);
      if (Number.isFinite(marca) && marca > 0) ping = `${Math.max(0, Date.now() - marca * 1000)} ms`;
    } catch {}

    const memoria = process.memoryUsage();
    const uptime = formatoTiempo(process.uptime());

    const tick = String.fromCharCode(96);\n    const texto = [
      "⌗°亗°₊",
      `\`Usuario:\` *${nombre}*`,
      `\`Rango:\` *${rango}*`,
      "────────────────",
      `❀ \`Ping:\` ${ping}`,
      "────────────────",
      `*ⴵ* \`Uptime:\` [ ${uptime} ]`,
      "────────────────",
      "*ⴵ* \`Último en reiniciar:\` No registrado",
      "*ⴵ* \`Último en actualizar:\` No registrado",
      `ꕥ \`RAM usada:\` ${mb(memoria.rss)} MB`,
      `ꕥ \`Almac. usado:\` ${obtenerAlmacenamiento()}`,
      "────────────────",
    ].join("\n");

    return enviartexto(texto);
  },
};
