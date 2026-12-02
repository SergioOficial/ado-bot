/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * lib/database.js — almacenamiento SQLite compatible con los plugins actuales.
 *
 * Los plugins conservan db.users[id].coins++, db.chats[id].x = true, etc.
 * Los objetos se instrumentan con Proxy y solo se escriben las filas tocadas.
 * La migración desde database.json se hace una sola vez y el JSON se elimina
 * únicamente después de verificar la transacción y conservar una copia .bak.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { BASE_DATOS } from "./rutas.js";

const dbFile = path.join(path.dirname(BASE_DATOS), "database.sqlite");
const jsonFile = BASE_DATOS;
const INTERVALO_AUTOGUARDADO = Math.max(
  5000,
  Number.parseInt(process.env.DB_SAVE_INTERVAL || "15000", 10) || 15000
);

let sqlite;
let roots;
let records;
let dirtyRoots = new Map();
let dirtyRecords = new Map();
let proxyCache = new WeakMap();

const esMapa = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const claveRegistro = (ns, key) => JSON.stringify([ns, String(key)]);

function abrirSQLite() {
  if (sqlite) return sqlite;
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  sqlite = new DatabaseSync(dbFile);
  sqlite.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;");
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ado_roots (
      name TEXT PRIMARY KEY,
      is_map INTEGER NOT NULL,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS ado_records (
      namespace TEXT NOT NULL,
      record_key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (namespace, record_key)
    );
    CREATE TABLE IF NOT EXISTS ado_meta (
      name TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  roots = sqlite.prepare("SELECT name, is_map, value FROM ado_roots");
  records = sqlite.prepare("SELECT namespace, record_key, value FROM ado_records");
  return sqlite;
}

function estadoListo() {
  return sqlite.prepare("SELECT value FROM ado_meta WHERE name = 'ready'").get()?.value === "1";
}

function leerTodo() {
  const data = {};
  const tipos = new Map();
  for (const row of roots.all()) {
    if (row.is_map) {
      data[row.name] = {};
      tipos.set(row.name, "map");
    } else {
      data[row.name] = JSON.parse(row.value);
      tipos.set(row.name, "value");
    }
  }
  for (const row of records.all()) {
    if (!esMapa(data[row.namespace])) data[row.namespace] = {};
    data[row.namespace][row.record_key] = JSON.parse(row.value);
  }
  return { data, tipos };
}

function comprobarIntegridad() {
  const resultado = sqlite.prepare("PRAGMA integrity_check").all();
  if (resultado.length !== 1 || Object.values(resultado[0])[0] !== "ok") {
    throw new Error("SQLite no superó PRAGMA integrity_check.");
  }
}

function insertarTodo(data) {
  const db = abrirSQLite();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("DELETE FROM ado_records; DELETE FROM ado_roots;");
    const rootInsert = db.prepare("INSERT INTO ado_roots(name, is_map, value) VALUES (?, ?, ?)");
    const rowInsert = db.prepare("INSERT INTO ado_records(namespace, record_key, value) VALUES (?, ?, ?)");
    for (const [name, value] of Object.entries(data)) {
      if (esMapa(value)) {
        rootInsert.run(name, 1, null);
        for (const [key, item] of Object.entries(value)) {
          rowInsert.run(name, key, JSON.stringify(item));
        }
      } else {
        rootInsert.run(name, 0, JSON.stringify(value));
      }
    }
    db.prepare("INSERT INTO ado_meta(name, value) VALUES ('ready', '1') ON CONFLICT(name) DO UPDATE SET value='1'").run();
    const reconstruido = leerTodo().data;
    if (!isDeepStrictEqual(data, reconstruido)) {
      throw new Error("La comprobación de lectura después de importar no coincide con el JSON original.");
    }
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
}

function guardarCopiaYEliminarJSON() {
  if (!fs.existsSync(jsonFile)) return;
  const copia = `${jsonFile}.migrado-${Date.now()}.bak`;
  fs.copyFileSync(jsonFile, copia);
  // Verificar la copia antes de quitar el archivo de origen.
  const originalHash = fs.readFileSync(jsonFile);
  const copiaHash = fs.readFileSync(copia);
  if (!originalHash.equals(copiaHash)) {
    throw new Error("La copia de seguridad no coincide; database.json se conserva.");
  }
  fs.unlinkSync(jsonFile);
  console.log(`🧾 JSON migrado; copia de seguridad: ${path.basename(copia)}`);
}

function marcarRoot(name, tipo, value) {
  dirtyRoots.set(name, { tipo, value });
  for (const k of dirtyRecords.keys()) {
    const [ns] = JSON.parse(k);
    if (ns === name) dirtyRecords.delete(k);
  }
}

function marcarRegistro(ns, key, value, borrar = false) {
  dirtyRecords.set(claveRegistro(ns, key), { ns, key: String(key), value, borrar });
}

function envolverRegistro(value, ns, key, raizRegistro = value) {
  if (!value || typeof value !== "object") return value;
  const existente = proxyCache.get(value);
  if (existente) return existente;
  const proxy = new Proxy(value, {
    get(target, prop, receiver) {
      return envolverRegistro(Reflect.get(target, prop, receiver), ns, key, raizRegistro);
    },
    set(target, prop, nuevo) {
      const anterior = target[prop];
      const ok = Reflect.set(target, prop, nuevo, target);
      if (ok && !Object.is(anterior, nuevo)) marcarRegistro(ns, key, raizRegistro);
      return ok;
    },
    deleteProperty(target, prop) {
      if (!Object.prototype.hasOwnProperty.call(target, prop)) return true;
      const ok = Reflect.deleteProperty(target, prop);
      if (ok) marcarRegistro(ns, key, raizRegistro);
      return ok;
    },
  });
  proxyCache.set(value, proxy);
  return proxy;
}

function envolverMapa(name, value) {
  if (!esMapa(value)) return value;
  const existente = proxyCache.get(value);
  if (existente) return existente;
  const proxy = new Proxy(value, {
    get(target, prop, receiver) {
      return envolverRegistro(Reflect.get(target, prop, receiver), name, prop);
    },
    set(target, prop, nuevo) {
      const ok = Reflect.set(target, prop, nuevo, target);
      if (ok) marcarRegistro(name, prop, target[prop]);
      return ok;
    },
    deleteProperty(target, prop) {
      const ok = Reflect.deleteProperty(target, prop);
      if (ok) marcarRegistro(name, prop, undefined, true);
      return ok;
    },
  });
  proxyCache.set(value, proxy);
  return proxy;
}

function crearDataProxy(data, tipos) {
  proxyCache = new WeakMap();
  return new Proxy(data, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      return tipos.get(prop) === "map" ? envolverMapa(prop, value) : value;
    },
    set(target, prop, value) {
      const ok = Reflect.set(target, prop, value, target);
      if (!ok) return false;
      if (esMapa(value)) {
        tipos.set(prop, "map");
        marcarRoot(prop, "map", value);
      } else {
        tipos.set(prop, "value");
        marcarRoot(prop, "value", value);
      }
      return true;
    },
    deleteProperty(target, prop) {
      const ok = Reflect.deleteProperty(target, prop);
      if (ok) {
        tipos.delete(prop);
        marcarRoot(prop, "delete");
      }
      return ok;
    },
  });
}

function aplicarCambios() {
  if (!dirtyRoots.size && !dirtyRecords.size) return false;
  const db = abrirSQLite();
  db.exec("BEGIN IMMEDIATE");
  try {
    const rootUpsert = db.prepare(`
      INSERT INTO ado_roots(name, is_map, value) VALUES (?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET is_map=excluded.is_map, value=excluded.value
    `);
    const borrarRoot = db.prepare("DELETE FROM ado_roots WHERE name=?");
    const borrarNamespace = db.prepare("DELETE FROM ado_records WHERE namespace=?");
    const upsert = db.prepare(`
      INSERT INTO ado_records(namespace, record_key, value) VALUES (?, ?, ?)
      ON CONFLICT(namespace, record_key) DO UPDATE SET value=excluded.value
    `);
    const borrar = db.prepare("DELETE FROM ado_records WHERE namespace=? AND record_key=?");

    for (const [name, cambio] of dirtyRoots) {
      if (cambio.tipo === "delete") {
        borrarRoot.run(name);
        borrarNamespace.run(name);
      } else if (cambio.tipo === "map") {
        rootUpsert.run(name, 1, null);
        borrarNamespace.run(name);
        for (const [key, value] of Object.entries(cambio.value)) {
          upsert.run(name, key, JSON.stringify(value));
        }
      } else {
        rootUpsert.run(name, 0, JSON.stringify(cambio.value));
        borrarNamespace.run(name);
      }
    }

    for (const cambio of dirtyRecords.values()) {
      if (dirtyRoots.get(cambio.ns)?.tipo === "delete") continue;
      if (cambio.borrar) borrar.run(cambio.ns, cambio.key);
      else upsert.run(cambio.ns, cambio.key, JSON.stringify(cambio.value));
    }
    db.exec("COMMIT");
    dirtyRoots.clear();
    dirtyRecords.clear();
    return true;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    console.error("❌ Error guardando SQLite:", error.message);
    return false;
  }
}

global.db = {
  // Estructura inicial compatible; si falla la carga, queda bloqueada.
  data: { users: {}, settings: {}, chats: {} },
  _bloqueada: false,
  _guardando: false,
  get file() { return dbFile; },
};

global.loadDatabase = function loadDatabase() {
  let db;
  try {
    db = abrirSQLite();
  } catch (error) {
    global.db._bloqueada = true;
    throw new Error(`No se pudo abrir database.sqlite: ${error.message}`, { cause: error });
  }
  const tieneJSON = fs.existsSync(jsonFile);

  if (!estadoListo()) {
    if (tieneJSON) {
      let parsed;
      try {
        parsed = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
        if (!esMapa(parsed)) throw new Error("La raíz de database.json debe ser un objeto.");
      } catch (error) {
        global.db._bloqueada = true;
        throw new Error(`No se pudo migrar database.json: ${error.message}. El archivo original se conserva.`, { cause: error });
      }
      insertarTodo(parsed);
      comprobarIntegridad();
      guardarCopiaYEliminarJSON();
      console.log("✅ database.json migrado y verificado en SQLite.");
    } else {
      insertarTodo({ users: {}, settings: {}, chats: {} });
      comprobarIntegridad();
      console.log("🗄️ Nueva base SQLite creada.");
    }
  } else {
    comprobarIntegridad();
    if (tieneJSON) {
      // Si el proceso anterior terminó después del COMMIT, SQLite ya es la
      // fuente válida; se conserva otra copia antes de retirar el JSON sobrante.
      guardarCopiaYEliminarJSON();
    }
  }

  const { data, tipos } = leerTodo();
  global.db.data = crearDataProxy(data, tipos);
  global.db._bloqueada = false;
  dirtyRoots.clear();
  dirtyRecords.clear();
  console.log("✅ Base de datos SQLite cargada correctamente.");
  return global.db.data;
};

global.saveDatabase = function saveDatabase(force = false) {
  if (global.db._bloqueada || global.db._guardando) return false;
  global.db._guardando = true;
  try {
    if (force) {
      // JSON round-trip convierte los proxies en objetos planos y mantiene
      // exactamente el contrato serializable que usa el almacenamiento.
      const plano = JSON.parse(JSON.stringify(global.db.data));
      insertarTodo(plano);
      dirtyRoots.clear();
      dirtyRecords.clear();
      return true;
    }
    return aplicarCambios();
  } catch (error) {
    console.error("❌ No se pudo guardar SQLite:", error.message);
    return false;
  } finally {
    global.db._guardando = false;
  }
};

const autoguardado = setInterval(() => {
  global.saveDatabase();
}, INTERVALO_AUTOGUARDADO);
autoguardado.unref?.();

export function detenerAutoguardado({ guardar = true } = {}) {
  clearInterval(autoguardado);
  if (guardar) global.saveDatabase(true);
  try { sqlite?.exec("PRAGMA wal_checkpoint(PASSIVE)"); } catch {}
}

export { dbFile, INTERVALO_AUTOGUARDADO };
export default global.db;
