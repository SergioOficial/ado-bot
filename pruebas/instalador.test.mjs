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
