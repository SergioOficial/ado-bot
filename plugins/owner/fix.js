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
 * - Guarda los cambios locales versionados en un stash y luego los restaura.
 * - No toca archivos nuevos/no versionados ni carpetas de runtime.
 * - Si hay conflicto al restaurar, conserva el stash para recuperación.
 * - Comprueba que la base de datos no esté versionada y hace una copia.
 * - No ejecuta reset --hard ni limpia archivos.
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
  const archivos = cantidad ? await git(["diff", "--name-only", "HEAD..origin/main"]) : "";
  return { local, remoto, cantidad, archivos };
}

/** Aparta solo modificaciones de archivos que Git ya tiene versionados. */
async function guardarCambiosLocales() {
  const cambios = await git(["status", "--porcelain", "--untracked-files=no"]);
  if (!cambios) return "";
  await git(["stash", "push", "--message", `ADO-Bot .fix respaldo ${new Date().toISOString()}`]);
  return await git(["rev-parse", "-q", "--verify", "refs/stash"]);
}

/**
 * Aparta únicamente archivos no versionados que chocan con rutas de origin/main.
 * La copia queda dentro de .git y no se pierde durante el merge.
 */
async function apartarArchivosNuevosEnConflicto(archivosRemotos) {
  const remotos = new Set(archivosRemotos.split("\n").filter(Boolean));
  const nuevos = (await git(["ls-files", "--others", "--exclude-standard"])).split("\n").filter(Boolean);
  const conflictos = nuevos.filter((archivo) => remotos.has(archivo));
  if (!conflictos.length) return { directorio: "", archivos: [] };
  const gitDir = await git(["rev-parse", "--git-dir"]);
  const raizGit = path.isAbsolute(gitDir) ? gitDir : path.resolve(RAIZ, gitDir);
  const directorio = path.join(raizGit, "ado-fix-untracked-backups", Date.now() + "-" + process.pid);
  const movidos = [];
  try {
    for (const archivo of conflictos) {
      const origen = path.resolve(RAIZ, archivo);
      if (!origen.startsWith(RAIZ + path.sep)) throw new Error("Ruta local no válida: " + archivo);
      const info = fs.lstatSync(origen);
      if (!info.isFile() && !info.isSymbolicLink()) throw new Error("No es un archivo normal: " + archivo);
      const destino = path.join(directorio, archivo);
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      fs.renameSync(origen, destino);
      movidos.push({ archivo, destino });
    }
    return { directorio, archivos: movidos.map((item) => item.archivo) };
  } catch (error) {
    for (const item of movidos.reverse()) {
      const origen = path.resolve(RAIZ, item.archivo);
      if (!fs.existsSync(origen)) {
        fs.mkdirSync(path.dirname(origen), { recursive: true });
        fs.renameSync(item.destino, origen);
      }
    }
    throw error;
  }
}

async function restaurarArchivosApartados(respaldo) {
  if (!respaldo || !respaldo.archivos.length) return [];
  const pendientes = [];
  for (const archivo of [...respaldo.archivos].reverse()) {
    const origen = path.join(respaldo.directorio, archivo);
    const destino = path.resolve(RAIZ, archivo);
    if (fs.existsSync(destino)) { pendientes.push(archivo); continue; }
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.renameSync(origen, destino);
  }
  return pendientes;
}

/**
 * Restaura solo archivos locales que no cambiaron en la actualización.
 * Si un mismo archivo cambió localmente y en GitHub, se deja guardado en stash
 * para no sobrescribir ni mezclar a ciegas dos versiones distintas.
 */
async function restaurarCambiosLocales(referencia, archivosRemotos) {
  if (!referencia) return { pendientes: [] };
  const locales = (await git(["diff", "--name-only", `${referencia}^1`, referencia]))
    .split("\n").filter(Boolean);
  const remotos = new Set(archivosRemotos.split("\n").filter(Boolean));
  const seguros = locales.filter((archivo) => !remotos.has(archivo));
  const pendientes = locales.filter((archivo) => remotos.has(archivo));

  if (seguros.length) {
    await git(["restore", "--source", referencia, "--staged", "--worktree", "--", ...seguros]);
  }

  if (!pendientes.length) {
    const primero = await git(["rev-parse", "-q", "--verify", "refs/stash"]);
    if (primero === referencia) await git(["stash", "drop", "stash@{0}"]);
  }
  return { pendientes };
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

      const cambiosVersionados = await git(["status", "--porcelain", "--untracked-files=no"]);
      const cambiosNuevos = await git(["ls-files", "--others", "--exclude-standard"]);
      await enviartexto("🔎 *Buscando actualizaciones en GitHub…*");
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
          (cambiosVersionados || cambiosNuevos
            ? "\\n🛡️ *Cambios locales detectados:* se conservarán. Los versionados se respaldarán y restaurarán; si un archivo nuevo choca con uno de GitHub, su copia se guardará dentro de .git.\\n"
            : "") +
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

      // Respaldar la base antes de actualizar, sin incluirla en Git.
      let respaldo = "";
      if (fs.existsSync(BASE_DATOS)) {
        fs.mkdirSync(TMP, { recursive: true });
        const destino = path.join(TMP, `database-fix-${Date.now()}-${process.pid}.json`);
        fs.copyFileSync(BASE_DATOS, destino, fs.constants.COPYFILE_EXCL);
        respaldo = path.relative(RAIZ, destino).replaceAll("\\", "/");
      }

      const stashLocal = await guardarCambiosLocales();
      let respaldoNuevos = { directorio: "", archivos: [] };
      let mergeRealizado = false;
      try {
        respaldoNuevos = await apartarArchivosNuevosEnConflicto(estado.archivos);
        const antes = await git(["rev-parse", "--short", "HEAD"]);
        await git(["merge", "--ff-only", "origin/main"]);
        mergeRealizado = true;
        const restauracion = await restaurarCambiosLocales(stashLocal, estado.archivos);
        const despues = await git(["rev-parse", "--short", "HEAD"]);

        const supervisado =
          process.env.LEVI_VIGILADO === "1" &&
          typeof process.send === "function" &&
          process.connected;

        await enviartexto(
          "✅ *ADO-Bot actualizado correctamente.*\n\n" +
          `> Versión: ${antes} → ${despues}\n` +
          (respaldo ? `> Copia de la base: ${respaldo}\n` : "> No había archivo de base de datos que respaldar.\n") +
          (stashLocal
            ? (restauracion.pendientes.length
              ? `> Los cambios en archivos que también llegaron desde GitHub se guardaron en Git stash: ${restauracion.pendientes.join(", ")}.\n`
              : "> Tus cambios locales compatibles se restauraron correctamente.\n")
            : "> No había cambios locales versionados que restaurar.\n") +
          (respaldoNuevos.archivos.length
            ? "> " + respaldoNuevos.archivos.length + " archivo(s) local(es) en conflicto se conservaron dentro de " + path.relative(RAIZ, respaldoNuevos.directorio).replaceAll("\\", "/") + ": " + respaldoNuevos.archivos.join(", ") + ".\\n"
            : (cambiosNuevos ? "> Los archivos nuevos y carpetas locales se conservaron intactos.\\n" : "")) +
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
        if (respaldoNuevos.archivos.length && !mergeRealizado) {
          try {
            const pendientes = await restaurarArchivosApartados(respaldoNuevos);
            if (pendientes.length) {
              await enviartexto(
                "⚠️ *Algunos archivos locales siguen apartados porque la ruta ya existe:*\\n" +
                pendientes.join(", ") +
                "\\n> Copia conservada en: " + path.relative(RAIZ, respaldoNuevos.directorio).replaceAll("\\\\", "/")
              );
            }
          } catch (restauracion) {
            console.error("Los archivos locales apartados siguen respaldados:", restauracion?.message || restauracion);
            await enviartexto(
              "⚠️ *No pude devolver automáticamente algunos archivos locales.*\\n" +
              "> Respaldo conservado en: " + path.relative(RAIZ, respaldoNuevos.directorio).replaceAll("\\\\", "/")
            );
          }
        }
        if (stashLocal && !mergeRealizado) {
          try {
            await restaurarCambiosLocales(stashLocal, "");
          } catch (restauracion) {
            console.error("El stash local se conserva para recuperación:", stashLocal, restauracion?.message || restauracion);
            await enviartexto(
              "⚠️ *No pude restaurar automáticamente los cambios locales.*\n" +
              `> El respaldo sigue guardado en Git: ${stashLocal}\n` +
              "> No se eliminó. Hace falta resolver la restauración manualmente."
            );
          }
        }
        throw error;
      }
    } catch (error) {
      const detalle = String(error?.stderr || error?.message || error).trim().slice(0, 1200);
      await enviartexto(
        "❌ *No pude completar la comprobación/actualización.*\n\n" +
        `_${detalle}_\n\n` +
        "> No se ejecutó ningún reset ni borrado de archivos. Los cambios locales se conservaron."
      );
    }
  },
};
