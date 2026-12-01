/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * scripts/probar.mjs — corre todas las pruebas que NO abren WhatsApp.
 *
 *   npm run probar
 *
 * Cada archivo de pruebas/pruebas/*.test.mjs exporta `pruebas`: una lista de
 * [nombre, función]. Si una función lanza, esa prueba falla y se sigue con las
 * demás, para ver todo lo roto de una vez.
 */
import { readdirSync } from "fs";
import { existsSync } from "fs";
import { join } from "path";
import { pathToFileURL } from "url";

// Sin dependencias instaladas no se puede comprobar nada: mejor decirlo claro
// que escupir una traza de «módulo no encontrado».
if (!existsSync(join(process.cwd(), "node_modules"))) {
  console.error("⚠️  Falta node_modules. Ejecuta primero:  npm install");
  process.exit(1);
}

const dir = join(process.cwd(), "pruebas");
const archivos = readdirSync(dir).filter((f) => f.endsWith(".test.mjs")).sort();

let pasan = 0;
const fallan = [];

for (const archivo of archivos) {
  const mod = await import(pathToFileURL(join(dir, archivo)).href);
  console.log(`\n📄 ${archivo}`);
  for (const [nombre, fn] of mod.pruebas || []) {
    try {
      await fn();
      pasan++;
      console.log(`  ✅ ${nombre}`);
    } catch (err) {
      fallan.push(`${archivo} · ${nombre}: ${err.message}`);
      console.log(`  ❌ ${nombre}\n     ${err.message}`);
    }
  }
}

console.log(`\n${pasan} pruebas pasan · ${fallan.length} fallan`);
// Dejar que Node procese errores asíncronos pendientes antes de terminar.
process.exitCode = fallan.length ? 1 : 0;
