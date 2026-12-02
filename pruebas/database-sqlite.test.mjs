/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * pruebas/database-sqlite.test.mjs — migración, eliminación segura y persistencia.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const modulo = pathToFileURL(path.resolve("lib/database.js")).href;

function ejecutar(cwd, codigo) {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", codigo], {
    cwd, encoding: "utf8", timeout: 15000,
  });
  assert.equal(r.status, 0, `proceso hijo falló:\n${r.stderr}\n${r.stdout}`);
  return r.stdout.trim();
}

export const pruebas = [
  ["migra database.json, conserva respaldo y elimina el JSON solo tras verificar SQLite", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "ado-sqlite-migrate-"));
    try {
      fs.mkdirSync(path.join(cwd, "lib"), { recursive: true });
      const original = {
        users: { "100@s.whatsapp.net": { coins: 125, profile: { name: "Sergio" }, items: ["a", "b"] } },
        settings: { "grupo@g.us": { welcome: true } },
        chats: { "grupo@g.us": { primaryBot: "100@s.whatsapp.net" } },
        custom: { activo: true },
      };
      fs.writeFileSync(path.join(cwd, "lib", "database.json"), JSON.stringify(original));
      ejecutar(cwd, `
        await import(${JSON.stringify(modulo)});
        global.loadDatabase();
        global.db.data.users["100@s.whatsapp.net"].coins += 25;
        global.db.data.users["100@s.whatsapp.net"].items.push("c");
        global.db.data.settings["grupo@g.us"].welcome = false;
        if (!global.saveDatabase()) throw new Error("No guardó cambios");
      `);
      assert.equal(fs.existsSync(path.join(cwd, "lib", "database.json")), false);
      assert.equal(fs.existsSync(path.join(cwd, "lib", "database.sqlite")), true);
      const copias = fs.readdirSync(path.join(cwd, "lib")).filter((n) => n.startsWith("database.json.migrado-") && n.endsWith(".bak"));
      assert.equal(copias.length, 1, "debe quedar una copia de seguridad idéntica");
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cwd, "lib", copias[0]), "utf8")), original);

      const salida = ejecutar(cwd, `
        await import(${JSON.stringify(modulo)});
        global.loadDatabase();
        console.log(JSON.stringify({
          coins: global.db.data.users["100@s.whatsapp.net"].coins,
          items: global.db.data.users["100@s.whatsapp.net"].items,
          welcome: global.db.data.settings["grupo@g.us"].welcome,
          primaryBot: global.db.data.chats["grupo@g.us"].primaryBot,
          custom: global.db.data.custom.activo
        }));
      `);
      assert.deepEqual(JSON.parse(salida.split("\\n").at(-1)), {
        coins: 150, items: ["a", "b", "c"], welcome: false,
        primaryBot: "100@s.whatsapp.net", custom: true,
      });
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  }],

  ["si database.json está dañado, no lo elimina ni crea una base vacía", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "ado-sqlite-bad-"));
    try {
      fs.mkdirSync(path.join(cwd, "lib"), { recursive: true });
      const origen = path.join(cwd, "lib", "database.json");
      fs.writeFileSync(origen, "{ JSON roto");
      const codigo = `
        await import(${JSON.stringify(modulo)});
        let fallo = false;
        try { global.loadDatabase(); } catch { fallo = true; }
        if (!fallo) process.exit(2);
      `;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", codigo], {
        cwd, encoding: "utf8", timeout: 15000,
      });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(fs.readFileSync(origen, "utf8"), "{ JSON roto");
      assert.equal(fs.existsSync(path.join(cwd, "lib", "database.sqlite")), true);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  }],
];
