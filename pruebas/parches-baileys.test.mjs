/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * pruebas/parches-baileys.test.mjs — el parche de Baileys está aplicado.
 *
 * Si `npm install` corrió con scripts (postinstall → scripts/patch-baileys.mjs),
 * la marca tiene que estar en el fork. Si falta, el reenvío de multimedia con
 * URL caducada vuelve a no pedirse (#2767).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { esVerdad, igual } from "./ayuda.mjs";

const RUTA = join(
  process.cwd(),
  "node_modules",
  "@itsliaaa",
  "baileys",
  "lib",
  "Utils",
  "messages.js",
);

export const pruebas = [
  ["el fork de Baileys está instalado", () => {
    esVerdad(existsSync(RUTA), `falta ${RUTA}; ejecuta: bash scripts/dependencias.sh`);
  }],

  ["el parche de reenvío de multimedia tiene su marca", () => {
    const src = readFileSync(RUTA, "utf8");
    esVerdad(src.includes("ADO_MEDIA_REUPLOAD_FIX"), "marca ADO_MEDIA_REUPLOAD_FIX ausente");
  }],

  ["la condición lee output.statusCode (Boom), no status", () => {
    const src = readFileSync(RUTA, "utf8");
    igual(
      src.includes("error?.output?.statusCode ?? error?.status"),
      true,
      "estadoHttp debe leer output.statusCode primero",
    );
    igual(
      src.includes("REUPLOAD_REQUIRED_STATUS.includes(error.status)"),
      false,
      "la condición vieja con .status ya no debe existir",
    );
  }],

  ["la lista de reenvío acepta también el 403", () => {
    const src = readFileSync(RUTA, "utf8");
    esVerdad(
      /REUPLOAD_REQUIRED_STATUS = \[410, 404, 403\]/.test(src),
      "falta el 403 en REUPLOAD_REQUIRED_STATUS",
    );
  }],
];
