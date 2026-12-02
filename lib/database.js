/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * lib/database.js — almacenamiento JSON optimizado y con escritura atómica.
 *
 * Se conserva la API usada por todos los plugins:
 *   - global.db.data
 *   - global.loadDatabase()
 *   - global.saveDatabase()
 *
 * Optimizaciones:
 *   1. El autoguardado revisa cambios cada 15 segundos, no cada segundo.
 *   2. Cada revisión hace una sola serialización de la base.
 *   3. La misma cadena serializada se usa para comparar y guardar.
 *   4. JSON compacto para reducir espacio y escrituras en el hosting.
 *   5. Escritura temporal + rename atómico y protección ante JSON dañado.
 *
 * No se cambia la estructura de users/settings/chats ni los datos existentes.
 */

import fs from "fs";
import path from "path";
import { BASE_DATOS } from "./rutas.js";

const dbFile = BASE_DATOS;
const INTERVALO_AUTOGUARDADO = Math.max(
  5000,
  Number.parseInt(process.env.DB_SAVE_INTERVAL || "15000", 10) || 15000
);

global.db = {
  data: {
    users: {},
    settings: {},
    chats: {}
  },
  _snapshot: "{}",
  _bloqueada: false,
  _guardando: false
};

/**
 * Carga la base sin reemplazarla por una estructura vacía si el JSON está roto.
 */
global.loadDatabase = function loadDatabase() {
  if (fs.existsSync(dbFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(dbFile, "utf8"));

      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("La base debe contener un objeto JSON.");
      }

      for (const campo of ["users", "settings", "chats"]) {
        if (
          campo in parsed &&
          (!parsed[campo] ||
            typeof parsed[campo] !== "object" ||
            Array.isArray(parsed[campo]))
        ) {
          throw new Error(`El campo ${campo} debe ser un objeto.`);
        }
      }

      global.db.data = {
        users: {},
        settings: {},
        chats: {},
        ...parsed
      };

      global.db._bloqueada = false;
      console.log("✅ Base de datos cargada correctamente.");
    } catch (error) {
      console.error("❌ Error al leer database.json:", error.message);

      try {
        const apartado = `${dbFile}.roto-${Date.now()}`;
        fs.copyFileSync(dbFile, apartado);
        console.error(
          `   Se guardó una copia para revisarla en ${path.basename(apartado)}`
        );
      } catch (copiaError) {
        console.error("⚠️ No se pudo copiar la base dañada:", copiaError.message);
      }

      global.db._bloqueada = true;
      throw new Error(
        "Base de datos ilegible; restaura una copia antes de reiniciar.",
        { cause: error }
      );
    }
  } else {
    global.db._bloqueada = false;
    console.log("📁 Creando nueva base de datos...");

    if (!global.saveDatabase(true)) {
      global.db._bloqueada = true;
      throw new Error(
        "No se pudo crear la base de datos; revisa permisos y espacio."
      );
    }
  }

  // Snapshot compacto: coincide exactamente con el formato que se guarda.
  global.db._snapshot = JSON.stringify(global.db.data);
  return global.db.data;
};

/**
 * Serializa una sola vez. Si no cambió, no toca el disco.
 * El parámetro force se conserva para no romper llamadas existentes.
 */
global.saveDatabase = function saveDatabase(force = false) {
  if (global.db._bloqueada || global.db._guardando) return false;

  let serializado;
  try {
    serializado = JSON.stringify(global.db.data);
  } catch (error) {
    console.error("❌ No se pudo serializar la base de datos:", error.message);
    return false;
  }

  if (!force && serializado === global.db._snapshot) return false;

  const temporal = `${dbFile}.${process.pid}.tmp`;
  global.db._guardando = true;

  try {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    fs.writeFileSync(temporal, serializado, "utf8");
    fs.renameSync(temporal, dbFile);

    // Se reutiliza la cadena escrita: no hay un segundo JSON.stringify.
    global.db._snapshot = serializado;
    return true;
  } catch (error) {
    console.error("❌ Error al guardar database.json:", error.message);
    try {
      fs.unlinkSync(temporal);
    } catch {}

    return false;
  } finally {
    global.db._guardando = false;
  }
};

// Un intervalo más amplio reduce CPU y operaciones de disco en hostings modestos.
const autoguardado = setInterval(() => {
  global.saveDatabase();
}, INTERVALO_AUTOGUARDADO);

autoguardado.unref?.();

/** Fuerza el último guardado al apagar y permite detener el intervalo en pruebas. */
export function detenerAutoguardado({ guardar = true } = {}) {
  clearInterval(autoguardado);
  if (guardar) global.saveDatabase();
}

export { dbFile, INTERVALO_AUTOGUARDADO };
export default global.db;
