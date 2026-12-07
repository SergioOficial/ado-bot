/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * .fix — comprueba actualizaciones y pide confirmación antes de instalar.
 *
 * Seguridad:
 * - La primera ejecución solo consulta y muestra los archivos que cambiarían.
 * - Hay que volver a ejecutar .fix en menos de 60 segundos para confirmar.
 * - Solo acepta main y actualizaciones fast-forward.
 * - Se detiene si hay cambios locales o archivos sin seguimiento.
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
const CONFIRMACION_MS = 60_000;
const confirmaciones = new Map();

async function git(args) {
  const { stdout } = await ejecutar("git", args, {
    cwd: RAIZ,
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120_000,
  });
  return String(stdout || "").trim();
}

function claveDe(ctx) {
  return String(
    ctx.sender ||
    ctx.m?.key?.participant ||
    ctx.m?.key?.remoteJid ||
    ctx.from ||
    "owner"
  );
}

function limpiarConfirmaciones() {
  const ahora = Date.now();
  for (const [clave, dato] of confirmaciones) {
    if (ahora > dato.expira) confirmaciones.delete(clave);
  }
}

async function estadoActualizacion() {
  await git(["fetch", "--prune", "origin", "main"]);
  const local = await git(["rev-parse", "HEAD"]);
  const remoto = await git(["rev-parse", "origin/main"]);
  const cantidad = Number(await git(["rev-list", "--count", "HEAD..origin/main"])) || 0;
  const archivos = cantidad
    ? await git(["diff", "--name-status", "HEAD..origin/main"])
    : "";
  return { local, remoto, cantidad, archivos };
}

export default {
  command: ["fix", "update", "actualizar"],
  isOwner: true,
  execute: async (ctx) => {
    const { enviartexto, PREFIX = "." } = ctx;
    const clave = claveDe(ctx);
    limpiarConfirmaciones();

    try {
      const rama = await git(["branch", "--show-current"]);
      if (rama !== "main") {
        confirmaciones.delete(clave);
        return enviartexto(
          "⚠️ *No actualicé el bot.*\n> Esta instalación no está en la rama `main`. Cambia a `main` manualmente y vuelve a ejecutar el comando."
        );
      }

      const cambios = await git(["status", "--porcelain", "--untracked-files=normal"]);
      if (cambios) {
        confirmaciones.delete(clave);
        const lista = cambios.split("\n").slice(0, 15).map((linea) => `> ${linea}`).join("\n");
        return enviartexto(
          "⚠️ *Actualización bloqueada: hay archivos locales modificados o nuevos.*\n\n" +
          lista +
          "\n\n> No he cambiado ni borrado nada. Guarda esos cambios o haz una copia y vuelve a intentarlo."
        );
      }

      await enviartexto("🔎 *Buscando archivos y cambios nuevos en GitHub…*");
      const estado = await estadoActualizacion();

      if (estado.cantidad === 0) {
        confirmaciones.delete(clave);
        return enviartexto(
          "✅ *ADO-Bot ya está actualizado.*\n" +
          `> Versión local: ${estado.local.slice(0, 7)}\n` +
          "> No hay archivos nuevos ni actualizaciones pendientes en origin/main."
        );
      }

      const pendiente = confirmaciones.get(clave);
      if (!pendiente || Date.now() > pendiente.expira) {
        confirmaciones.set(clave, {
          remoto: estado.remoto,
          expira: Date.now() + CONFIRMACION_MS,
        });

        const lista = estado.archivos
          .split("\n")
          .filter(Boolean)
          .slice(0, 20)
          .map((linea) => `> ${linea}`)
          .join("\n");

        return enviartexto(
          "🆕 *Hay una actualización disponible para ADO-Bot.*\n\n" +
          `> Commits pendientes: ${estado.cantidad}\n` +
          (lista ? `\n*Archivos que cambiarán:*\n${lista}\n` : "") +
          "\n⚠️ *¿Quieres instalarla?*\n" +
          `> Escribe *${PREFIX}fix* otra vez dentro de 60 segundos para confirmar.\n` +
          "> Si no respondes, no se instala nada."
        );
      }

      if (pendiente.remoto !== estado.remoto) {
        confirmaciones.set(clave, {
          remoto: estado.remoto,
          expira: Date.now() + CONFIRMACION_MS,
        });
        return enviartexto(
          "🆕 *GitHub recibió más cambios mientras confirmabas.*\n" +
          `> Ahora hay ${estado.cantidad} commits pendientes.\n\n` +
          `> Revisa los archivos y vuelve a escribir *${PREFIX}fix* dentro de 60 segundos para confirmar esta versión.`
        );
      }

      confirmaciones.delete(clave);

      const rutaDb = path.relative(RAIZ, BASE_DATOS);
      const dbSeguida = await git(["ls-files", "--", rutaDb]);
      const dbRemota = await git(["ls-tree", "-r", "--name-only", "origin/main", "--", rutaDb]);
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

      const supervisado =
        process.env.LEVI_VIGILADO === "1" &&
        typeof process.send === "function" &&
        process.connected;

      await enviartexto(
        "✅ *ADO-Bot actualizado correctamente.*\n\n" +
        `> Versión: ${antes} → ${despues}\n` +
        (respaldo ? `> Copia de la base: ${respaldo}\n` : "> No había archivo de base de datos que respaldar.\n") +
        (supervisado
          ? "> Solicitando reinicio al supervisor…"
          : "> Reinicia el proceso desde tu hosting para cargar todos los cambios.")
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
        "❌ *No pude completar la comprobación/actualización.*\n\n" +
        `_${detalle}_\n\n` +
        "> No se ejecutó ningún reset ni borrado de archivos. Revisa el estado de Git antes de volver a intentarlo."
      );
    }
  },
};
