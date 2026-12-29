/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 *
 * Juegos nuevos: #math (botones, ~100 tipos por nivel, dos dificultades)
 * y Akinator online (wrapper akinator-client): mapeos y generador puros.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { _generarProblemaMath, _GENERADORES_MATH, _valorDeRespuestaMath } from "../plugins/fun/math.js";
import { _MAPA_RESPUESTAS_AKINATOR, _mensajeErrorAkinator } from "../plugins/fun/akinator.js";

test("math ado: solo facil/dificil, ~100 tipos cada uno", () => {
  assert.deepEqual(Object.keys(_GENERADORES_MATH).sort(), ["dificil", "facil"]);
  assert.ok(_GENERADORES_MATH.facil.length >= 100, `facil: ${_GENERADORES_MATH.facil.length} tipos`);
  assert.ok(_GENERADORES_MATH.dificil.length >= 100, `dificil: ${_GENERADORES_MATH.dificil.length} tipos`);
});

test("math ado: cada problema trae 4 opciones únicas con la correcta adentro", () => {
  for (const nivel of ["facil", "dificil"]) {
    for (let i = 0; i < 100; i++) {
      const p = _generarProblemaMath(nivel);
      assert.equal(p.opciones.length, 4);
      assert.equal(new Set(p.opciones).size, 4);
      assert.ok(p.opciones.includes(String(p.resultado)));
      assert.ok(Number.isFinite(p.resultado));
    }
  }
});

test("math ado: la respuesta se acepta por número o por letra", () => {
  const juego = { opciones: ["10", "-3", "42", "7"], respuesta: "42" };
  assert.equal(_valorDeRespuestaMath("42", juego), "42");
  assert.equal(_valorDeRespuestaMath(" c ", juego), "42");
  assert.equal(_valorDeRespuestaMath("hola", juego), null);
});

test("akinator ado: mapa del protocolo (0..4) y anti-bot con gracia", () => {
  assert.equal(_MAPA_RESPUESTAS_AKINATOR["si"], 0);
  assert.equal(_MAPA_RESPUESTAS_AKINATOR["no"], 1);
  assert.equal(_MAPA_RESPUESTAS_AKINATOR["nose"], 2);
  assert.equal(_MAPA_RESPUESTAS_AKINATOR["psi"], 3);
  assert.equal(_MAPA_RESPUESTAS_AKINATOR["pno"], 4);
  const antiBot = _mensajeErrorAkinator(Object.assign(new Error("challenge"), { code: "ANTI_BOT_CHALLENGE", retryAfter: 30 }));
  assert.match(antiBot, /anti-bot/);
  assert.match(antiBot, /30/);
});
