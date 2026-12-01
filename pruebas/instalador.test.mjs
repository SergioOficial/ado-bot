/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 *
 * pruebas/instalador.test.mjs — lo que puede romper una instalación.
 *
 * Dos cosas se rompieron de verdad y aquí quedan sujetas:
 *
 *   · el instalador escribía el registro del verificador en /tmp, y en Termux
 *     —que es donde se instala esto la mayoría de las veces— /tmp no existe.
 *     El instalador moría en el último paso, después de haber trabajado.
 *   · el verificador contaba los fallos y aun así terminaba en 0, así que el
 *     instalador decía «todo en su sitio» con un plugin roto dentro. Como los
 *     dos se encadenan, el error se tapaba entre los dos.
 */
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { spawnSync } from "child_process";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { esVerdad } from "./ayuda.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const leer = (ruta) => readFileSync(join(RAIZ, ruta), "utf8");

/** Las líneas que de verdad se ejecutan: los comentarios no cuentan. */
const codigo = (texto) =>
  texto
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .join("\n");

export const pruebas = [
  ["la suite no oculta errores asíncronos después de las pruebas", () => {
    const dir = mkdtempSync(join(tmpdir(), "ado-suite-"));
    try {
      mkdirSync(join(dir, "node_modules"));
      mkdirSync(join(dir, "pruebas"));
      writeFileSync(join(dir, "pruebas", "error.test.mjs"),
        'setTimeout(() => Promise.reject(new Error("fallo tardío")), 20); export const pruebas = [["ok", () => {}]];');
      const resultado = spawnSync(process.execPath, [join(RAIZ, "scripts/probar.mjs")], { cwd: dir, encoding: "utf8", timeout: 5000 });
      esVerdad(resultado.status !== 0 && resultado.stderr.includes("fallo tardío"), "se ocultó el fallo asíncrono");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }],
  ["npm 12 solo habilita Git con un lock de orígenes conocidos y revisiones fijas", () => {
    const dir = mkdtempSync(join(tmpdir(), "ado-lock-"));
    const ejecutar = (packages) => {
      writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ packages }));
      return spawnSync(process.execPath, [join(RAIZ, "scripts/verificar-lock-git.mjs")], { cwd: dir, encoding: "utf8" });
    };
    try {
      const ruta = "node_modules/libsignal";
      const valido = "git+https://github.com/whiskeysockets/libsignal-node.git#" + "a".repeat(40);
      esVerdad(ejecutar({ [ruta]: { resolved: valido } }).status === 0, "rechazó un origen y SHA válidos");
      esVerdad(ejecutar({ [ruta]: { resolved: valido.replace("a".repeat(40), "main") } }).status !== 0, "permitió una rama mutable");
      esVerdad(ejecutar({ [ruta]: { resolved: valido.replace("whiskeysockets", "otro") } }).status !== 0, "permitió otro origen");
      esVerdad(ejecutar({ "node_modules/desconocido": { resolved: valido } }).status !== 0, "permitió otro paquete");
      esVerdad(ejecutar({ "node_modules/desconocido": { resolved: "https://ejemplo.invalid/x.tgz" } }).status !== 0, "permitió otro servidor");
      esVerdad(ejecutar({ "node_modules/desconocido": { link: true } }).status !== 0, "permitió un enlace local");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }],
  ["el lock no reinstala paquetes huérfanos retirados", () => {
    const paquetes = JSON.parse(leer("package-lock.json")).packages;
    esVerdad(!paquetes["node_modules/git"], "volvió el paquete git no utilizado");
    esVerdad(!paquetes["node_modules/baileys_helper"], "volvió un paquete sin uso");
  }],
  ["Termux se detecta aunque el sistema se identifique como Linux", () => {
    const texto = leer("instalar.sh");
    const parte = texto.slice(texto.indexOf("detectar_entorno() {"), texto.indexOf("version_de()"));
    const script = `${parte}\nTERMUX_VERSION=0.118 PREFIX=/data/data/com.termux/files/usr; detectar_entorno; echo TERMUX=$TERMUX`;
    const resultado = spawnSync("bash", ["-c", script], { encoding: "utf8" });
    esVerdad(resultado.status === 0 && resultado.stdout.includes("TERMUX=1"), "Termux fue tratado como Linux genérico");
  }],
  ["la instalación respeta el lock y falla cuando npm falla", () => {
    const instalador = leer("instalar.sh");
    const helper = leer("scripts/dependencias.sh");
    esVerdad(instalador.includes('if ! SALIDA_NPM="$(bash scripts/dependencias.sh'), "debe respetar la salida del instalador de dependencias");
    esVerdad(helper.includes("node scripts/verificar-lock-git.mjs"), "falta la verificación de origen");
    esVerdad(helper.includes("npm_config_allow_git=all npm ci"), "falta el permiso temporal para npm 12");
    esVerdad(!helper.includes("npm install"), "no debe sustituir silenciosamente el lock");
  }],
  ["el instalador protege ramas y commits locales al actualizar", () => {
    const dir = mkdtempSync(join(tmpdir(), "ado-rama-"));
    const repo = join(dir, "repo");
    const ejecutar = (programa, args, cwd = dir) => spawnSync(programa, args, {
      cwd, encoding: "utf8", env: { ...process.env, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(dir, "gitconfig") },
    });
    const git = (...args) => {
      const r = ejecutar("git", args);
      if (r.status !== 0) throw new Error(r.stderr);
      return r.stdout.trim();
    };
    const instalar = (...args) => ejecutar("bash", [join(RAIZ, "instalar.sh"), "--dir", repo, "--sin-arrancar", ...args]);
    try {
      git("init", "--bare", join(dir, "origen.git"));
      git("init", "-b", "main", repo);
      git("-C", repo, "config", "user.name", "Prueba");
      git("-C", repo, "config", "user.email", "prueba@example.invalid");
      writeFileSync(join(repo, "archivo"), "original");
      git("-C", repo, "add", "archivo"); git("-C", repo, "commit", "-m", "inicial");
      git("-C", repo, "remote", "add", "origin", join(dir, "origen.git"));
      git("-C", repo, "push", "origin", "main");
      git("-C", repo, "checkout", "-b", "otra");
      let r = instalar();
      esVerdad(r.status !== 0 && r.stderr.includes("no en 'main'"), "aceptó una rama distinta");
      git("-C", repo, "checkout", "main");
      writeFileSync(join(repo, "archivo"), "cambio local");
      git("-C", repo, "commit", "-am", "local");
      const antes = git("-C", repo, "rev-parse", "HEAD");
      r = instalar();
      esVerdad(r.status !== 0 && r.stderr.includes("commits locales"), "indicó que un commit local era la versión publicada");
      esVerdad(git("-C", repo, "rev-parse", "HEAD") === antes && readFileSync(join(repo, "archivo"), "utf8") === "cambio local", "modificó el trabajo local");
      r = ejecutar("bash", [join(RAIZ, "instalar.sh"), "--dir", join(dir, "no-existe"), "--actualizar"]);
      esVerdad(r.status !== 0 && r.stderr.includes("No existe una instalación"), "actualizar instaló desde cero");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }],
  ["el instalador avisa cuando faltan herramientas multimedia", () => {
    const texto = leer("instalar.sh");
    const bloque = texto.slice(texto.indexOf("comprobar_multimedia() {"), texto.indexOf("# ─────────────────────── dónde estamos"));
    const script = `hay() { return 1; }; paso() { :; }; bien() { :; }; aviso() { echo "$*"; }; dato() { echo "$*"; }; TERMUX=1; ${bloque}\ncomprobar_multimedia`;
    const r = spawnSync("bash", ["-c", script], { encoding: "utf8" });
    esVerdad(r.status === 0 && r.stdout.includes("ffmpeg") && r.stdout.includes("yt-dlp") && r.stdout.includes("pkg install"), "no informó qué falta ni cómo instalarlo");
  }],
  ["el instalador respeta la variable para no arrancar", () => {
    const texto = leer("instalar.sh");
    esVerdad(texto.includes('[ "${ADO_SIN_ARRANCAR:-0}" != "1" ] || QUIERE_ARRANCAR=0'), "no usa ADO_SIN_ARRANCAR");
  }],
  ["el instalador no escribe en /tmp a pelo", () => {
    const ejecutable = codigo(leer("instalar.sh"));
    esVerdad(!/\/tmp\//.test(ejecutable), "volvió a aparecer una ruta /tmp en el código");
  }],
  ["el instalador guarda el registro donde el sistema tenga temporal", () => {
    const texto = leer("instalar.sh");
    esVerdad(/mktemp/.test(texto), "debería pedir el temporal con mktemp");
    esVerdad(/\$DIR\/\.ado-verificar\.log/.test(texto), "falta el plan B dentro del propio repo");
    esVerdad(!/Mira el final de/.test(texto), "el aviso viejo hablaba de /tmp y ya no aplica");
  }],
  ["el instalador deja el comando 'ado' para no pelearse con las rutas", () => {
    const texto = leer("instalar.sh");
    esVerdad(/instalar_lanzador/.test(texto), "no se escribe ningún lanzador");
    esVerdad(/PREFIX[/]bin/.test(texto), "en Termux debería usar $PREFIX/bin");
    esVerdad(/case "\${1:-}"/.test(texto) || /ado update/.test(texto), "el lanzador no explica sus órdenes");
  }],
  ["el instalador arranca solo si hay terminal de verdad", () => {
    const texto = leer("instalar.sh");
    esVerdad(/QUIERE_ARRANCAR" = "auto"/.test(texto), "no distingue arranque manual de automático");
    esVerdad(/\[ ! -t 1 \]/.test(texto), "no mira si hay terminal antes de arrancar");
    esVerdad(/--sin-arrancar/.test(texto), "falta la opción de dejarlo listo sin arrancar");
  }],
  ["el verificador termina en error cuando algo falla", () => {
    const texto = leer("scripts/verificar.mjs");
    esVerdad(/if \(fallos\)/.test(texto), "no comprueba la cuenta de fallos al terminar");
    const resumen = texto.slice(texto.lastIndexOf("// ── Resumen"));
    esVerdad(/process\.exit\(1\)/.test(resumen), "el resumen no devuelve código de error");
    esVerdad(/fallos\+\+/.test(texto), "nadie cuenta los fallos");
  }],
];
