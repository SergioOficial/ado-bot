/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * pruebas/cheerio-compat.test.mjs — la capa de compatibilidad de cheerio-select
 * sigue aplicada en los dos builds tras `bash scripts/dependencias.sh`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as cheerioEsm from 'cheerio';
import { esVerdad, igual } from './ayuda.mjs';

const RAIZ = process.cwd();
const BASE = join(RAIZ, 'node_modules', 'cheerio-select');
const BUILDS = ['lib/esm/index.js', 'lib/index.js'];
const HTML = '<div class="nav"><a href="/x">hola</a><a href="/y">mundo</a></div>';
const require = createRequire(import.meta.url);

export const pruebas = [
  ["cheerio-select queda fijado en 2.1.0", () => {
    const pkg = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8'));
    igual(pkg.overrides['cheerio-select'], '2.1.0', 'override de cheerio-select');
    const instalado = JSON.parse(readFileSync(join(BASE, 'package.json'), 'utf8'));
    igual(instalado.version, '2.1.0', 'versión instalada');
  }],

  ["los dos builds tienen la capa de compatibilidad", () => {
    for (const build of BUILDS) {
      const archivo = join(BASE, build);
      esVerdad(existsSync(archivo), `falta ${build}; ejecuta bash scripts/dependencias.sh`);
      const fuente = readFileSync(archivo, 'utf8');
      esVerdad(!fuente.includes('_compileToken'), `${build} aún usa _compileToken`);
      esVerdad(!fuente.includes('DomUtils.isTag'), `${build} aún usa DomUtils.isTag`);
      esVerdad(fuente.includes('_compileUnsafe'), `${build} no usa _compileUnsafe`);
      esVerdad(fuente.includes('esTag ='), `${build} no define el sustituto de isTag`);
    }
  }],

  ["la capa es idempotente y no reescribe archivos ya adaptados", () => {
    const antes = BUILDS.map((b) => readFileSync(join(BASE, b), 'utf8'));
    const salida = execFileSync(process.execPath, [join(RAIZ, 'scripts', 'patch-cheerio-select.cjs')], {
      cwd: RAIZ, encoding: 'utf8',
    });
    esVerdad(salida.includes('ya aplicado'), 'no informó que ya estaba aplicada');
    igual(BUILDS.map((b) => readFileSync(join(BASE, b), 'utf8')), antes, 'los archivos no cambian');
  }],

  ["CommonJS: find, children, filter e is funcionan", () => {
    const cheerio = require('cheerio');
    const $ = cheerio.load(HTML);
    igual($('div.nav a').attr('href'), '/x', 'find');
    igual($('div.nav').children('a').length, 2, 'children');
    igual($('a').filter(':first-child').length, 1, 'filter');
    igual($('a').first().is('a[href]'), true, 'is');
  }],

  ["ESM: find, children, filter e is funcionan", () => {
    const $ = cheerioEsm.load(HTML);
    igual($('div.nav a').attr('href'), '/x', 'find');
    igual($('div.nav').children('a').length, 2, 'children');
    igual($('a').filter(':first-child').length, 1, 'filter');
    igual($('a').first().is('a[href]'), true, 'is');
  }],
];
