/**
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only · ver LICENSE y NOTICE
 *
 * npm 12: comprobar el origen y la revisión de las dependencias Git antes de
 * permitir su descarga durante el instalador. Esto no audita su contenido.
 */
import { readFileSync } from "node:fs";

const permitidos = new Map([
  ["node_modules/@ado/baileys", "https://github.com/SergioOficial/ado-baileys.git"],
  ["node_modules/libsignal", "https://github.com/whiskeysockets/libsignal-node.git"],
]);

try {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  if (!lock.packages || typeof lock.packages !== "object") throw new Error("Falta el árbol de paquetes en el lock");
  for (const [paquete, datos] of Object.entries(lock.packages)) {
    const resolved = String(datos.resolved || "");
    if (!resolved) {
      if (datos.link) throw new Error(`Enlace local no permitido: ${paquete}`);
      continue;
    }
    if (resolved.startsWith("https://registry.npmjs.org/")) continue;
    const match = /^git\+(https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.git)#([0-9a-f]{40})$/.exec(resolved);
    if (!match || permitidos.get(paquete) !== match[1]) throw new Error(`Origen o revisión Git no permitido: ${paquete}`);
  }
} catch (error) {
  console.error(`No se puede autorizar Git: ${error.message}`);
  process.exitCode = 1;
}
