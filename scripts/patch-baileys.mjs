/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * scripts/patch-baileys.mjs — parches sobre el motor de WhatsApp después del
 * install. Idempotente: si la marca ya está, no vuelve a tocar nada.
 *
 *   node scripts/patch-baileys.mjs           aplica
 *   node scripts/patch-baileys.mjs --check   solo comprueba (sale 1 si falta)
 *
 * ── A QUÉ PAQUETE SE APLICA ──────────────────────────────────────────────────
 * Al que esté puesto como motor: el oficial (@whiskeysockets/baileys, que es
 * el de por defecto desde el salto a 7.3.1) y, si está instalado, también al
 * fork (@itsliaaa/baileys), para poder volver a él con BAILEYS_PACKAGE.
 *
 * ── QUÉ PARCHEA ──────────────────────────────────────────────────────────────
 *  1. Reenvío de multimedia con URL caducada (WhiskeySockets/Baileys #2767):
 *     que el 403 también pida reenvío. El CDN responde 403 cuando la URL ya
 *     no sirve, igual que 410 y 404; si no está en la lista, el archivo se
 *     queda sin descargar.
 *  2. En el fork, además, la condición leía `error.status` en vez de
 *     `error.output.statusCode` (Boom): nunca se cumplía. La 7.2+ del oficial
 *     ya lo trae bien, así que ese cambio sólo se aplica si hace falta.
 *
 * El resto de arreglos de la familia (nonce de pairing, filtro de stage,
 * ack de <status>, AsyncLocalStorage compartido, guarda !isRetryResend) ya
 * vienen corregidos en 7.2+: no tocar lo que ya funciona.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MARCA = "// ADO_MEDIA_REUPLOAD_FIX";
const SOLO_CHECK = process.argv.includes("--check");

/** El motor puesto y el fork, si están instalados. */
const PAQUETES = [
  process.env.BAILEYS_PACKAGE,
  "@whiskeysockets/baileys",
  "@itsliaaa/baileys",
  "@ado/baileys",
].filter(Boolean);

function archivoDe(paquete) {
  return path.join(RAIZ, "node_modules", paquete, "lib", "Utils", "messages.js");
}

const LISTA_VIEJA = "const REUPLOAD_REQUIRED_STATUS = [410, 404];";
const LISTA_NUEVA = "const REUPLOAD_REQUIRED_STATUS = [410, 404, 403];";

const BLOQUE_VIEJO = `    const result = await downloadMsg().catch(async (error) => {
        if (ctx &&
            typeof error?.status === 'number' && // treat errors with status as HTTP failures requiring reupload
            REUPLOAD_REQUIRED_STATUS.includes(error.status)) {`;
const BLOQUE_NUEVO = `    const result = await downloadMsg().catch(async (error) => {
        // ADO_MEDIA_REUPLOAD_FIX: El fallo llega como Boom: el código HTTP
        // está en output.statusCode, no en status. Comprobando "status" la
        // condición nunca se cumplía y la URL caducada se quedaba sin pedir
        // reenvío (WhiskeySockets/Baileys #2767).
        const estadoHttp = error?.output?.statusCode ?? error?.status;
        if (ctx &&
            typeof estadoHttp === 'number' &&
            REUPLOAD_REQUIRED_STATUS.includes(estadoHttp)) {`;

/** Aplica los parches a un archivo. Devuelve una frase para el registro. */
function parchear(paquete, archivo) {
  const src = fs.readFileSync(archivo, "utf8");

  if (src.includes(LISTA_NUEVA)) {
    return `${paquete}: ya estaba (403 presente)`;
  }

  if (!src.includes(LISTA_VIEJA)) {
    return `${paquete}: no se encontró la lista de códigos, se deja como está`;
  }

  let out = src.replace(LISTA_VIEJA, LISTA_NUEVA);
  let extra = "";

  // El fork lee error.status; el oficial 7.2+ ya lee output.statusCode.
  if (out.includes(BLOQUE_VIEJO)) {
    out = out.replace(BLOQUE_VIEJO, BLOQUE_NUEVO);
    extra = " + condición Boom";
  } else if (!out.includes(MARCA) && !out.includes("error?.output?.statusCode ??")) {
    extra = " (la condición de Boom no se pudo tocar: revisar a mano)";
  }

  fs.writeFileSync(archivo, out);
  return `${paquete}: 403 añadido${extra}`;
}

const existentes = PAQUETES.filter((p) => fs.existsSync(archivoDe(p)));

if (!existentes.length) {
  console.error("[patch-baileys] ✗ no hay ningún motor de WhatsApp instalado.");
  console.error("   Ejecuta primero: npm install");
  process.exit(1);
}

const oficial = existentes.includes("@whiskeysockets/baileys");

if (SOLO_CHECK) {
  const faltan = existentes.filter((p) => !fs.readFileSync(archivoDe(p), "utf8").includes("410, 404, 403"));
  if (faltan.length) {
    console.error(`[patch-baileys] ✗ reenvío SIN el 403 en: ${faltan.join(", ")}`);
    console.error("   Ejecuta: node scripts/patch-baileys.mjs");
    process.exit(1);
  }
  console.log("[patch-baileys] ✅ reenvío de multimedia: 403 presente en todos los motores");
  process.exit(0);
}

for (const paquete of existentes) {
  console.log(`[patch-baileys] ${parchear(paquete, archivoDe(paquete))}`);
}

if (!oficial) {
  console.warn("[patch-baileys] ⚠️  el motor oficial no está instalado; sólo se parcheó el fork.");
}
