/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * .fix — actualiza ADO-Bot desde origin/main sin borrar cambios locales.
 *
 * Seguridad:
 * - Si hay cambios locales o archivos sin seguimiento, se detiene.
 * - Solo acepta la rama main y actualizaciones fast-forward.
 * - Comprueba que la base de datos no esté versionada y hace una copia.
 * - No ejecuta reset --hard ni elimina archivos.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { BASE_DATOS } from "../../lib/rutas.js";

const ejecutar = promisify(execFile);
const RAIZ = process.cwd();
const TMP = path.join(RAIZ, "tmp");

async function git(args) {
  const { stdout } = await ejecutar("git", args, {
    cwd: RAIZ,
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120_000,
  });
  return String(stdout || "").trim();
}

export default {
  command: ["fix", "update", "actualizar"],
  isOwner: true,
  execute: async (ctx) => {
    const { enviartexto } = ctx;
    await enviartexto("⏳ *Comprobando actualización de ADO-Bot…*");

    try {
      const rama = await git(["branch", "--show-current"]);
      if (rama !== "main") {
        return enviartexto(
          "⚠️ *No actualicé el bot.*\n> Esta instalación no está en la rama `main`. Cambia a `main` manualmente y vuelve a ejecutar el comando."
        );
      }

      const cambios = await git(["status", "--porcelain", "--untracked-files=normal"]);
      if (cambios) {
        const lista = cambios.split("\n").slice(0, 15).map((linea) => `> ${linea}`).join("\n");
        return enviartexto(
          "⚠️ *Actualización cancelada: hay archivos locales modificados o nuevos.*\n\n" +
          lista +
          "\n\n> No he cambiado ni borrado nada. Guarda esos cambios o haz una copia y vuelve a intentarlo."
        );
      }

      await git(["fetch", "--prune", "origin", "main"]);

      const dbSeguida = await git(["ls-files", "--", path.relative(RAIZ, BASE_DATOS)]);
      const dbRemota = await git(["ls-tree", "-r", "--name-only", "origin/main", "--", path.relative(RAIZ, BASE_DATOS)]);
      if (dbSeguida || dbRemota) {
        return enviartexto(
          "❌ *Actualización bloqueada.*\n> La ruta de la base de datos aparece controlada por Git. No apliqué cambios para evitar sobrescribir datos."
        );
      }

      let respaldo = "";
      if (fs.existsSync(BASE_DATOS)) {
        fs.mkdirSync(TMP, { recursive: true });
        const destino = path.join(TMP, `database-fix-${Date.now()}-${process.pid}.json`);
        fs.copyFileSync(BASE_DATOS, destino, fs.constants.COPYFILE_EXCL);
        respaldo = path.relative(RAIZ, destino).replaceAll("\\", "/");
      }

      const antes = await git(["rev-parse", "--short", "HEAD"]);
      await git(["merge", "--ff-only", "origin/main"]);
      const despues = await git(["rev-parse", "--short", "HEAD"]);
      const resumen = antes === despues
        ? `ya estaba actualizado (*${despues}*)`
        : `* ${antes} → ${despues} *`;

      const supervisado =
        process.env.LEVI_VIGILADO === "1" &&
        typeof process.send === "function" &&
        process.connected;

      await enviartexto(
        "✅ *ADO-Bot actualizado*\n\n" +
        `> ${resumen}\n` +
        (respaldo ? `> Copia de la base: ${respaldo}\n` : "> No había archivo de base de datos que respaldar.\n") +
        (supervisado
          ? "> Solicitando reinicio al supervisor…"
          : "> Reinicia el proceso desde tu hosting para cargar los cambios.")
      );

      if (supervisado) {
        setTimeout(() => {
          try {
            process.send("restart");
          } catch (error) {
            console.error("No se pudo solicitar el reinicio:", error?.message || error);
          }
        }, 2000);
      }
    } catch (error) {
      const detalle = String(error?.stderr || error?.message || error).trim().slice(0, 1200);
      await enviartexto(
        "❌ *No pude completar la actualización.*\n\n" +
        `_${detalle}_\n\n` +
        "> No se ejecutó ningún reset ni borrado de archivos. Revisa el estado de Git antes de volver a intentarlo."
      );
    }
  },
};
