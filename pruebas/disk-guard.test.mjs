/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 */
// Disk Budget Guard en modo shadow: mide, registra y no borra.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_BUDGETS,
  DENYLIST,
  createDiskGuard,
  estimateHoursToFull,
  isDenied,
} from "../lib/disk-guard.js";

const MB = 1024 * 1024;
const DISCO_1GB = 1024 * MB;
const CAMPOS_JOURNAL = [
  "ts",
  "class",
  "bytes",
  "action",
  "reason",
  "legacyExceeded",
  "freeBytes",
  "projectedFullHours",
  "budgetBytes",
  "legacyMaxBytes",
];

const raices = [];
function raiz() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ado-disk-guard-"));
  raices.push(dir);
  return dir;
}
process.on("exit", () => {
  for (const dir of raices) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

function archivoDisco(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "");
  fs.truncateSync(file, bytes);
}

function foto(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (actual) => {
    for (const entry of fs.readdirSync(actual, { withFileTypes: true })) {
      const full = path.join(actual, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const st = fs.statSync(full);
        out.push([path.relative(dir, full), st.size, st.mtimeMs]);
      }
    }
  };
  walk(dir);
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

function lineas(journal) {
  if (!fs.existsSync(journal)) return [];
  return fs
    .readFileSync(journal, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export const pruebas = [
  [
    "la denylist es inmutable y cubre código, configuración, sesión, DB y backups",
    () => {
      assert.ok(Object.isFrozen(DENYLIST));
      assert.throws(() => DENYLIST.push("cache"), TypeError);
      const root = raiz();
      for (const rel of [
        "lib/disk-guard.js",
        "boot/arranque.js",
        "plugins/descargas/play.js",
        "config.js",
        "env.js",
        "session/creds.json",
        "Sessions/Owner/creds.json",
        "sub/SubBots/1/creds.json",
        "lib/database.json",
        "backups/pre-actualizacion",
        "media/audio-cover.jpg",
        "media/cache-ytdlp/.env",
        "cache/play-audio/.env",
      ]) {
        assert.equal(isDenied(path.join(root, rel), root), true, rel);
      }
      for (const rel of [
        "cache/play-audio/pista.mp3",
        "media/cache-ytdlp/video.mp4",
        "tmp/descarga.bin",
        "logs/shin.log",
        "bin/.tmp/x.tmp",
      ]) {
        assert.equal(isDenied(path.join(root, rel), root), false, rel);
      }
    },
  ],
  [
    "los presupuestos por clase son los acordados",
    () => {
      assert.equal(DEFAULT_BUDGETS["play-audio"].budgetBytes, 150 * MB);
      assert.equal(DEFAULT_BUDGETS["play-audio"].legacyMaxBytes, 350 * MB);
      assert.equal(DEFAULT_BUDGETS.ytdlp.budgetBytes, 150 * MB);
      assert.equal(DEFAULT_BUDGETS.ytdlp.legacyMaxBytes, 250 * MB);
      assert.equal(DEFAULT_BUDGETS.tmp.budgetBytes, 75 * MB);
      assert.equal(DEFAULT_BUDGETS.logs.budgetBytes, 50 * MB);
    },
  ],
  [
    "ytdlp se mide como caché y avisa al superar su presupuesto",
    () => {
      const root = raiz();
      archivoDisco(path.join(root, "media", "cache-ytdlp", "video.mp4"), 200 * MB);
      const guard = createDiskGuard({
        root,
        journalPath: path.join(root, "tmp", "disk-guard.jsonl"),
        freeBytes: () => DISCO_1GB,
      });
      const entry = guard.revisar().classes.find((c) => c.class === "ytdlp");
      assert.equal(entry.bytes, 200 * MB);
      assert.equal(entry.reason, "over_budget");
      assert.equal(entry.budgetBytes, 150 * MB);
      assert.equal(entry.legacyExceeded, false);
      assert.equal(entry.action, "observe");
    },
  ],
  [
    "el presupuesto global avisa al superar el 80% del disco",
    () => {
      const root = raiz();
      const guard = createDiskGuard({
        root,
        journalPath: path.join(root, "tmp", "disk-guard.jsonl"),
        freeBytes: () => 100 * MB,
        totalBytes: () => 1024 * MB,
      });
      const entry = guard.revisar().classes.find((c) => c.class === "global");
      assert.equal(entry.bytes, 924 * MB);
      assert.equal(entry.budgetBytes, Math.floor(1024 * MB * 0.8));
      assert.equal(entry.reason, "over_budget");
      assert.equal(entry.freeBytes, 100 * MB);
    },
  ],
  [
    "20 pistas de 50 MB en play-audio: over_budget y nada borrado",
    () => {
      const root = raiz();
      const dir = path.join(root, "cache", "play-audio");
      for (let i = 0; i < 20; i++) archivoDisco(path.join(dir, `pista-${i}.mp3`), 50 * MB);
      const antes = foto(dir);
      const journalPath = path.join(root, "tmp", "disk-guard.jsonl");
      const guard = createDiskGuard({ root, journalPath, freeBytes: () => 64 * MB });
      const entry = guard.revisar().classes.find((c) => c.class === "play-audio");
      assert.equal(entry.bytes, 1000 * MB);
      assert.equal(entry.reason, "over_budget");
      assert.equal(entry.legacyExceeded, true);
      assert.equal(entry.action, "observe");
      assert.deepEqual(foto(dir), antes, "el escaneo no debe tocar los archivos");
    },
  ],
  [
    "el journal es JSONL de campos fijos y sólo rota sus propios archivos",
    () => {
      const root = raiz();
      const journalPath = path.join(root, "tmp", "disk-guard.jsonl");
      const guard = createDiskGuard({
        root,
        journalPath,
        journalMaxBytes: 300,
        journalKeep: 2,
        freeBytes: () => DISCO_1GB,
      });
      for (let i = 0; i < 8; i++) guard.revisar();
      const actuales = lineas(journalPath);
      assert.ok(actuales.length >= 1);
      for (const linea of actuales) {
        assert.equal(linea.action, "observe");
        assert.deepEqual(Object.keys(linea).sort(), [...CAMPOS_JOURNAL].sort());
      }
      assert.ok(fs.existsSync(journalPath + ".1"));
      assert.ok(!fs.existsSync(journalPath + ".2"));
    },
  ],
  [
    "estimateHoursToFull usa la mediana y no proyecta si el espacio no baja",
    () => {
      assert.equal(estimateHoursToFull([]), null);
      assert.equal(estimateHoursToFull([{ ts: 0, freeBytes: 1000 * MB }]), null);
      assert.equal(
        estimateHoursToFull([
          { ts: 0, freeBytes: 1000 * MB },
          { ts: 3_600_000, freeBytes: 900 * MB },
        ]),
        9
      );
      assert.equal(
        estimateHoursToFull([
          { ts: 0, freeBytes: 1000 * MB },
          { ts: 3_600_000, freeBytes: 1000 * MB },
        ]),
        null
      );
    },
  ],
  [
    "iniciar() escanea por intervalo y detener() lo apaga",
    async () => {
      const root = raiz();
      const journalPath = path.join(root, "tmp", "disk-guard.jsonl");
      const guard = createDiskGuard({ root, journalPath, freeBytes: () => DISCO_1GB });
      guard.iniciar({ intervalMs: 10 });
      await new Promise((resolve) => setTimeout(resolve, 45));
      guard.detener();
      const antes = lineas(journalPath).length;
      assert.ok(antes >= 6, `sólo se escribieron ${antes} entradas`);
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.equal(lineas(journalPath).length, antes, "detener() debe detener los escaneos");
    },
  ],
];
