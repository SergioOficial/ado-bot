/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { strict as assert } from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { crearRouter } from "../boot/router.js";
import perfil from "../plugins/perfil/perfil.js";

const dbModulo = pathToFileURL(path.join(process.cwd(), "lib", "database.js")).href;
function conBase(fuente, contenido) {
  const tmp = path.join(process.cwd(), "tmp");
  fs.mkdirSync(tmp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmp, "base-roxi-"));
  fs.mkdirSync(path.join(dir, "lib"));
  const archivo = path.join(dir, "lib", "database.json");
  if (contenido !== undefined) fs.writeFileSync(archivo, contenido);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(dbModulo)});\n${fuente}`], { cwd: dir, encoding: "utf8", timeout: 10000 });
    return { ...resultado, archivo: fs.existsSync(archivo) ? fs.readFileSync(archivo, "utf8") : null, sqlite: fs.existsSync(path.join(dir, "lib", "database.sqlite")) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

export const pruebas = [
  ["el router procesa todos los mensajes del lote", async () => {
    const recibidos = [];
    const router = crearRouter({
      sock: { sendMessage: async () => ({}) }, config: { prefix: ["."] },
      commands: new Map([["ping", { execute: async ({ args }) => recibidos.push(args[0]) }]]),
      obtenerDb: () => ({ users: {}, chats: {} }), autorReal: (m) => m.key.participant,
      esOwner: () => false, esAdminGrupo: async () => false,
    });
    const mensaje = (n) => ({ key: { remoteJid: "grupo@g.us", participant: `${n}@s.whatsapp.net`, id: String(n) }, message: { conversation: `.ping ${n}` } });
    await router({ type: "notify", messages: [mensaje(1), mensaje(2), mensaje(3)] });
    assert.deepEqual(recibidos, ["1", "2", "3"]);
  }],
  ["SQLite no escribe si no hay cambios después de guardar", () => {
    const r = conBase(`global.loadDatabase(); global.db.data.users.prueba = { coins: 5 }; if (!global.saveDatabase()) process.exit(31); if (global.saveDatabase()) process.exit(32); console.log(JSON.stringify(global.db.data));`);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.archivo, null, "database.json se elimina tras migrar");
    assert.equal(r.sqlite, true, "se creó SQLite en la carpeta temporal");
    const datos = JSON.parse(r.stdout.trim().split("\n").at(-1));
    assert.equal(datos.users.prueba.coins, 5);
  }],
  ["una base corrupta no se sustituye por una base vacía", () => {
    const texto = "{ archivo dañado";
    const r = conBase(`let falló = false; try { global.loadDatabase(); } catch { falló = true; } if (!falló) process.exit(41); global.db.data.users.otro = {}; if (global.saveDatabase(true)) process.exit(42);`, texto);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.archivo, texto);
  }],
  ["perfil no falla con experiencia negativa", async () => {
    let enviado;
    await perfil.execute({
      sock: { profilePictureUrl: async () => "https://example.org/a.jpg", sendMessage: async (_jid, msg) => { enviado = msg; } },
      sender: "12345678@s.whatsapp.net", from: "grupo", m: {}, args: [], enviartexto: () => {},
      db: { users: { "12345678@s.whatsapp.net": { nombre: "Prueba", exp: -20, nivel: 1 } } },
      config: { prefix: ["."], footer: "" }, getTargetFromMsg: () => ({ jid: null }),
    });
    assert.match(enviado.caption, /Prueba/);
  }],
];

pruebas.push(
  ["identidades de otros países y LID no reciben permisos de dueño", async () => {
    const { mismoNumero } = await import("../lib/grupo.js");
    const { esDueno } = await import("../boot/arranque.js");
    const { config } = await import("../config.js");
    assert.equal(mismoNumero("5351234567", "5751234567"), false);
    const numero = config.owners[0].number;
    assert.equal(esDueno(`${numero}@lid`, { user: { id: "11111111111@s.whatsapp.net" } }), false);
    assert.equal(esDueno(`${numero}@s.whatsapp.net`, { user: { id: "11111111111@s.whatsapp.net" } }), true);
  }],
);

pruebas.push(
  ["un LID no se selecciona como teléfono cuando existe un PN alternativo", async () => {
    const { autorReal } = await import("../boot/arranque.js");
    const mensaje = { key: { participant: "234567890123456@lid", participantAlt: "5351234567@s.whatsapp.net", remoteJid: "120363123456789000@g.us" } };
    assert.equal(autorReal(mensaje), "5351234567@s.whatsapp.net");
  }],
);

pruebas.push(
  ["si no se puede abrir SQLite, el arranque queda bloqueado", () => {
    const r = conBase(`const fs = (await import("node:fs")).default; fs.mkdirSync(process.cwd() + "/lib/database.sqlite"); let fallo = false; try { global.loadDatabase(); } catch { fallo = true; } if (!fallo || !global.db._bloqueada) process.exit(45);`);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.archivo, null);
  }],
);
