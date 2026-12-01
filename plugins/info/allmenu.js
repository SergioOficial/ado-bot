/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera. Ver LICENSE y NOTICE.
 * Parte portada y adaptada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD).
 *
 * .allmenu: catálogo de comandos cargados, dividido en páginas.
 * .menucat: categorías del mismo catálogo usado por .menu.
 */
import { commands } from "../../pluginLoader.js";
import { catalogo } from "../../lib/menu-ayuda.js";

/** Separa por líneas sin perder comandos; no divide nombres entre páginas. */
export function paginarLineas(lineas, limite = 2800) {
  const paginas = [];
  let actual = "";
  for (const valor of lineas) {
    const linea = String(valor);
    if (linea.length > limite) throw new Error("Una línea del catálogo supera el límite");
    const siguiente = actual ? `${actual}\n${linea}` : linea;
    if (siguiente.length > limite) {
      paginas.push(actual);
      actual = linea;
    } else actual = siguiente;
  }
  if (actual) paginas.push(actual);
  return paginas;
}

export function paginasCatalogo(grupos, prefijo) {
  const lineas = [];
  for (const grupo of grupos) {
    lineas.push(`\n${grupo.emoji || "📂"} *${grupo.titulo}*`);
    for (const comando of grupo.comandos) lineas.push(`• ${prefijo}${comando.nombre}`);
  }
  return paginarLineas(lineas);
}

export default {
  command: ["allmenu", "comandos", "menucat", "categorias"],
  execute: async (ctx) => {
    const { comando, enviartexto, PREFIX, sock, from, m } = ctx;
    const p = PREFIX || ".";
    const grupos = catalogo(commands);
    if (!grupos.length) return enviartexto("⚠️ Los comandos todavía no están cargados. Inténtalo de nuevo en un momento.");

    if (comando === "menucat" || comando === "categorias") {
      const total = grupos.reduce((n, grupo) => n + grupo.comandos.length, 0);
      const filas = grupos.map((g) => {
        // La categoría Mascotas comparte carpeta con RPG: se busca por título.
        const clave = g.solo ? g.titulo.toLowerCase() : g.carpeta;
        return `│ ${g.emoji || "📂"} ${g.titulo} · ${g.comandos.length} · ${p}menu ${clave}`;
      });
      return enviartexto(`📂 *Categorías* (${grupos.length})\n\n${filas.join("\n")}\n\n> ${total} comandos principales · ${p}allmenu`);
    }

    const paginas = paginasCatalogo(grupos, p);
    const argumento = String(ctx.args?.[0] || "1");
    if (!/^\d+$/.test(argumento)) return enviartexto(`Usa *${p}allmenu <número>* para elegir una página.`);
    const numero = Number(argumento);
    if (!Number.isSafeInteger(numero) || numero < 1 || numero > paginas.length) {
      return enviartexto(`📚 Hay ${paginas.length} página(s). Usa *${p}allmenu 1* hasta *${p}allmenu ${paginas.length}*.`);
    }
    const texto = `📚 *Todos los comandos* · ${numero}/${paginas.length}\n${paginas[numero - 1]}\n\n` +
      `> Categorías: ${p}menucat${numero < paginas.length ? ` · Siguiente: ${p}allmenu ${numero + 1}` : ""}`;
    try {
      return await sock.sendMessage(from, { image: { url: "https://i.postimg.cc/tCxLWwN2/1795823999862.jpg" }, caption: texto }, { quoted: m });
    } catch (error) {
      console.error("⚠️ No se pudo enviar allmenu con imagen:", error?.message || error);
      return enviartexto(texto);
    }
  },
};
