/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Juegos nuevos de texto: poker, blackjack, palabra, ahorcado, batalla,
 * laberinto, matemáticas, carrera y buscaminas.
 *
 * .memoria ya existe en Ado como juego HTML (plugins/fun/memoria.js) y
 * .batalla ya existe en el RPG (plugins/rpg/pelea.js), así que no se duplican:
 * este archivo registra los otros ocho juegos.
 */

import { JUEGOS, iniciarJuego, responderJuego, haySesion } from "../../lib/juegos/index.js";

export default Object.entries(JUEGOS)
  .filter(([id]) => id !== "memoria" && id !== "batalla")
  .map(([id, definicion]) => ({
    command: [id],
    category: "fun",
    description: definicion.descripcion,
    execute: async (ctx) => {
      const entrada = (ctx.args || []).join(" ").trim();
      const chat = ctx.from;
      const usuario = ctx.sender;
      if (!entrada) {
        if (haySesion(id, chat, usuario)) {
          return ctx.enviartexto(`🎮 Ya tienes una partida de *${definicion.nombre}* en curso.\n> Responde con \`${definicion.uso}\`.`);
        }
        const inicio = iniciarJuego(id, chat, usuario);
        return ctx.enviartexto(inicio ? inicio.texto : "No se pudo iniciar el juego.");
      }
      const resultado = responderJuego(id, chat, usuario, entrada);
      return ctx.enviartexto(resultado.texto);
    },
  }));
