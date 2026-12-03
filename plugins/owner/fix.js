/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * .fix / .update — actualiza ADO-Bot conservando la base SQLite.
 */
import { exec } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const correr = promisify(exec);
const RAIZ = process.cwd();
const TMP = path.join(RAIZ, "tmp");

async function git(comando) {
  const { stdout } = await correr(`git ${comando}`, {
    cwd: RAIZ,
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120_000,
  });
  return stdout.trim();
}

function guardarSQLite() {
  if (typeof global.saveDatabase !== "function") {
    throw new Error("El guardado SQLite no está disponible.");
  }
  if (!global.saveDatabase(true)) {
    throw new Error("No se pudieron guardar los datos en SQLite.");
  }

  // La ruta canónica la define lib/database.js. En instalaciones antiguas
  // global.db.file puede no estar expuesta; en ese caso se usa la ubicación
  // oficial, sin buscar ni respaldar bases de otras carpetas.
  const candidatos = [
    typeof global.db?.file === "string" ? global.db.file : null,
    path.join(RAIZ, "lib", "database.sqlite"),
  ].filter(Boolean);
  const dbFile = candidatos.find((archivo) => fs.existsSync(archivo));
  if (!dbFile) {
    throw new Error("No se encontró lib/database.sqlite. Comprueba que la base esté cargada antes de actualizar.");
  }

  fs.mkdirSync(TMP, { recursive: true });
  const respaldo = path.join(TMP, `database-fix-${Date.now()}-${process.pid}.sqlite`);
  const conexion = new DatabaseSync(dbFile);
  try {
    // VACUUM INTO genera una copia coherente e independiente, incluso con WAL.
    const destinoSQL = respaldo.replace(/'/g, "''");
    conexion.exec(`VACUUM INTO '${destinoSQL}'`);
  } finally {
    conexion.close();
  }
  if (!fs.existsSync(respaldo) || fs.statSync(respaldo).size === 0) {
    throw new Error("La copia de seguridad SQLite quedó vacía.");
  }
  return respaldo;
}

export default {
  command: ["fix", "update", "actualizar"],
  isOwner: true,
  execute: async (ctx) => {
    const { enviartexto, db, from, PREFIX } = ctx;
    await enviartexto("⏳ *Buscando actualizaciones en GitHub…*");

    try {
      const sucios = (await git("status --porcelain")).split("\n").filter(Boolean);

      if (sucios.length) {
        fs.mkdirSync(TMP, { recursive: true });
        const marca = new Date().toISOString().replace(/[:.]/g, "-");
        const parche = path.join(TMP, `parche-${marca}.patch`);
        let guardado = false;
        try {
          const diff = await git("diff HEAD");
          fs.writeFileSync(parche, diff, "utf8");
          guardado = true;
        } catch {
          guardado = false;
        }

        const clave = "confirmarFix";
        db.chats ||= {};
        db.chats[from] ||= {};
        const pedido = Number(db.chats[from][clave]) || 0;
        const confirmado = pedido && Date.now() - pedido < 5 * 60_000;

        if (!confirmado) {
          db.chats[from][clave] = Date.now();
          global.saveDatabase?.();
          const lista = sucios.slice(0, 12).map((linea) => `> ${linea}`).join("\n");
          return enviartexto(
            `⚠️ *Hay ${sucios.length} archivo(s) con cambios locales.*\n\n${lista}` +
            (sucios.length > 12 ? `\n> …y ${sucios.length - 12} más` : "") +
            (guardado ? `\n\nHe guardado un parche en ` + "`tmp/" + path.basename(parche) + "`." : "") +
            `\n> Si continúo, esos cambios de código serán reemplazados por los de GitHub.\n` +
            `> Para confirmar, escribe ${PREFIX}fix otra vez en los próximos 5 minutos.\n> Si no, no se modifica nada.`
          );
        }
        delete db.chats[from][clave];
        global.saveDatabase?.();
      }

      let respaldo;
      try {
        respaldo = guardarSQLite();
      } catch (error) {
        return enviartexto(`❌ No pude respaldar la base SQLite: ${error.message}. No se actualizará el código.`);
      }

      let resumen;
      try {
        await git("fetch origin main");

        // La base SQLite nunca debe formar parte del repositorio remoto ni local.
        const seguida = await git("ls-files -- lib/database.sqlite lib/database.sqlite-wal lib/database.sqlite-shm");
        const remota = await git("ls-tree -r --name-only origin/main -- lib/database.sqlite lib/database.sqlite-wal lib/database.sqlite-shm");
        if (seguida || remota) {
          return enviartexto("❌ La base SQLite aparece controlada por Git. Detuve la actualización para proteger tus datos.");
        }

        const antes = await git("rev-parse --short HEAD");
        await git("reset --hard origin/main");
        const despues = await git("rev-parse --short HEAD");
        resumen = antes === despues ? `ya estaba al día (*${antes}*)` : `*${antes}* → *${despues}*`;
      } catch (error) {
        return enviartexto(`❌ No pude completar la actualización:\n_${error.message}_\n\n> La copia SQLite está en tmp/${path.basename(respaldo)}.`);
      }

      const supervisado = process.env.LEVI_VIGILADO === "1" &&
        typeof process.send === "function" && process.connected;

      await enviartexto(
        `✅ *ADO-Bot actualizado*\n\n> ${resumen}\n> Base: SQLite guardada y respaldada en ` +
        `tmp/${path.basename(respaldo)}\n> database.json: no se utiliza.\n\n` +
        (supervisado
          ? "♻️ Solicitando reinicio al supervisor…"
          : "⚠️ Reinicia el bot desde el hosting para aplicar los cambios.")
      );

      if (supervisado) {
        setTimeout(() => {
          try {
            process.send("restart");
          } catch (error) {
            console.error("⚠️ No se pudo solicitar el reinicio:", error?.message || error);
          }
        }, 2000);
      }
    } catch (error) {
      await enviartexto(`❌ Error inesperado en .fix: ${error.message}`);
    }
  },
};
