/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * scripts/patch-baileys.mjs — parches sobre @itsliaaa/baileys después del
 * install. Idempotente: si la marca ya está, no vuelve a tocar nada.
 *
 *   node scripts/patch-baileys.mjs           aplica
 *   node scripts/patch-baileys.mjs --check   solo comprueba (sale 1 si falta)
 *
 * ── QUÉ PARCHEA ──────────────────────────────────────────────────────────────
 *  1. Reenvío de multimedia con URL caducada (WhiskeySockets/Baileys #2767):
 *     el error llega como Boom y el código HTTP vive en output.statusCode,
 *     no en status. Comprobando "status" la condición nunca se cumplía y la
 *     URL caducada se quedaba sin pedir reenvío. También se acepta el 403.
 *
 * El resto de arreglos de la familia (nonce de pairing, filtro de stage,
 * ack de <status>, AsyncLocalStorage compartido, guarda !isRetryResend)
 * ya vienen corregidos en el fork: no tocar lo que ya funciona.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVO = path.join(
  RAIZ,
  "node_modules",
  "@itsliaaa",
  "baileys",
  "lib",
  "Utils",
  "messages.js",
);
const MARCA = "// ADO_MEDIA_REUPLOAD_FIX";

const SOLO_CHECK = process.argv.includes("--check");

function fallar(mensaje) {
  console.error(`[patch-baileys] ✗ ${mensaje}`);
  process.exit(1);
}

if (!fs.existsSync(ARCHIVO)) {
  fallar(
    "no existe node_modules/@itsliaaa/baileys/lib/Utils/messages.js. " +
      "Ejecuta primero: bash scripts/dependencias.sh",
  );
}

const src = fs.readFileSync(ARCHIVO, "utf8");

if (src.includes(MARCA)) {
  console.log("[patch-baileys] ✅ reenvío de multimedia: ya aplicado");
  process.exit(0);
}

if (SOLO_CHECK) {
  fallar("reenvío de multimedia SIN aplicar (ejecuta: node scripts/patch-baileys.mjs)");
}

// ── 1. Lista de códigos que piden reenvío (añadir el 403) ───────────────────
const listaVieja = "const REUPLOAD_REQUIRED_STATUS = [410, 404];";
const listaNueva = "const REUPLOAD_REQUIRED_STATUS = [410, 404, 403];";
if (src.split(listaVieja).length - 1 !== 1) {
  fallar("ancla de REUPLOAD_REQUIRED_STATUS no encontrada (¿cambió el fork?)");
}

// ── 2. Condición: output.statusCode (Boom) en vez de status ─────────────────
const bloqueViejo = `    const result = await downloadMsg().catch(async (error) => {
        if (ctx &&
            typeof error?.status === 'number' && // treat errors with status as HTTP failures requiring reupload
            REUPLOAD_REQUIRED_STATUS.includes(error.status)) {`;
const bloqueNuevo = `    const result = await downloadMsg().catch(async (error) => {
        // ADO_MEDIA_REUPLOAD_FIX: El fallo llega como Boom: el código HTTP
        // está en output.statusCode, no en status. Comprobando "status" la
        // condición nunca se cumplía y la URL caducada se quedaba sin pedir
        // reenvío (WhiskeySockets/Baileys #2767).
        const estadoHttp = error?.output?.statusCode ?? error?.status;
        if (ctx &&
            typeof estadoHttp === 'number' &&
            REUPLOAD_REQUIRED_STATUS.includes(estadoHttp)) {`;
if (src.split(bloqueViejo).length - 1 !== 1) {
  fallar("ancla del bloque de reenvío no encontrada (¿cambió el fork?)");
}

let out = src.replace(listaVieja, listaNueva).replace(bloqueViejo, bloqueNuevo);

if (!out.includes(MARCA)) fallar("el parche no dejó su marca");
fs.writeFileSync(ARCHIVO, out);
console.log("[patch-baileys] ✅ 1. reenvío de multimedia con URL caducada aplicado");
