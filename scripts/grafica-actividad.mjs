/**
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only · ver LICENSE y NOTICE
 *
 * Instantánea local de commits de la rama principal. No consulta servicios
 * externos; se actualiza al ejecutar npm run readme desde un clon con historia.
 */
import { execFileSync } from "node:child_process";

export function graficaActividad(fechas, hoy = new Date()) {
  const fin = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()));
  const grupos = Array(6).fill(0);
  for (const fecha of fechas) {
    const momento = new Date(fecha);
    const dias = Math.floor((fin.getTime() - Date.UTC(momento.getUTCFullYear(), momento.getUTCMonth(), momento.getUTCDate())) / 86400000);
    if (Number.isFinite(dias) && dias >= 0 && dias < 42) grupos[5 - Math.floor(dias / 7)]++;
  }
  const max = Math.max(1, ...grupos);
  const barra = grupos.map((n, i) => {
    const h = Math.round(n / max * 120);
    const x = 75 + i * 115;
    return `<rect x="${x}" y="${185 - h}" width="65" height="${h}" rx="5" fill="#e970b0"/><text x="${x + 32}" y="${175 - h}" text-anchor="middle" fill="#f8d6eb" font-size="14">${n}</text><text x="${x + 32}" y="210" text-anchor="middle" fill="#bba9c2" font-size="12">${i === 5 ? "actual" : `−${5 - i} sem.`}</text>`;
  }).join("");
  const corte = fin.toISOString().slice(0, 10);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 260" role="img" aria-label="Actividad de commits de Ado-Bot durante seis semanas, corte ${corte}"><rect width="800" height="260" rx="16" fill="#16121e"/><text x="28" y="34" fill="#f8e9f4" font-family="sans-serif" font-size="19" font-weight="bold">Actividad de commits · últimas 6 semanas</text><g font-family="sans-serif">${barra}</g><text x="28" y="241" fill="#bba9c2" font-family="sans-serif" font-size="12">Instantánea al ${corte} UTC · semanas de 7 días · rama principal</text></svg>`;
}

export function fechasDeGit(raiz) {
  const opciones = { cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  const ref = (() => {
    try { execFileSync("git", ["rev-parse", "--verify", "origin/main"], opciones); return "origin/main"; }
    catch { return "HEAD"; }
  })();
  if (execFileSync("git", ["rev-parse", "--is-shallow-repository"], opciones).trim() === "true") {
    throw new Error("El clon no tiene historial completo; la gráfica anterior se conserva");
  }
  return execFileSync("git", ["log", ref, "--since=45 days ago", "--format=%cI"], opciones).split("\n").filter(Boolean);
}
