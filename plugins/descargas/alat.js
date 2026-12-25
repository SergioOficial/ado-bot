/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Plugin de búsqueda de anime en Latanime.
 *
 * Nota: este comando localiza fichas y episodios y comparte sus páginas
 * oficiales. No descarga ni reenvía copias de episodios protegidos.
 */
import * as cheerio from "cheerio";
import { pedirSeguro, validarURL } from "../../lib/red-segura.js";

const BASE = "https://latanime.org";
const UA = "Mozilla/5.0 (compatible; AdoBot/4.0; +https://github.com/SergioOficial/ado-bot)";
const MAX_HTML = 3 * 1024 * 1024;
const HOSTS = new Set(["latanime.org", "www.latanime.org"]);

function limpiar(texto) {
  return String(texto || "").replace(/\s+/g, " ").trim().slice(0, 180);
}

function urlLatanime(href, base) {
  try {
    const u = new URL(href, base);
    if (u.protocol !== "https:" || !HOSTS.has(u.hostname.toLowerCase())) return null;
    return u.href;
  } catch {
    return null;
  }
}

async function obtenerPagina(url) {
  const destino = await validarURL(url);
  if (!HOSTS.has(destino.hostname.toLowerCase())) {
    throw new Error("El sitio respondió con un dominio no permitido.");
  }
  const respuesta = await pedirSeguro(destino.href, {
    max: MAX_HTML,
    plazo: 20000,
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" }
  });
  if (respuesta.estado < 200 || respuesta.estado >= 300) {
    throw new Error("Latanime no respondió correctamente (" + respuesta.estado + ").");
  }
  return cheerio.load(respuesta.buffer.toString("utf8"));
}

function extraerResultados($, base) {
  const vistos = new Set();
  const resultados = [];
  $("a[href]").each((_, nodo) => {
    const enlace = $(nodo);
    const href = urlLatanime(enlace.attr("href"), base);
    const titulo = limpiar(enlace.text() || enlace.attr("title") || enlace.find("img").attr("alt"));
    if (!href || !titulo || titulo.length < 3 || vistos.has(href)) return;
    if (/^(inicio|ver más|siguiente|anterior|login|registrarse)$/i.test(titulo)) return;
    if (!/anime|episodio|capitulo|temporada|jujutsu|naruto|bleach/i.test(titulo + " " + href)) {
      // Las tarjetas del catálogo suelen tener slugs de series; se conservan
      // las rutas internas descriptivas y se descartan enlaces de navegación.
      if (new URL(href).pathname.split("/").filter(Boolean).length < 1) return;
    }
    vistos.add(href);
    resultados.push({ titulo, href });
  });
  return resultados.slice(0, 12);
}

export default {
  command: ["alat", "latanime"],
  menuNames: ["alat"],
  execute: async (ctx) => {
    const { args, enviartexto, sock, from, m, config } = ctx;
    const consulta = args.join(" ").trim();
    const prefijo = config?.prefix?.[0] || ".";
    if (!consulta || /^(ayuda|help)$/i.test(consulta)) {
      return enviartexto(
        "《✧》 *Ado Anime · Latanime*\n\n" +
        "Busca series y capítulos en el catálogo:\n" +
        "• " + prefijo + "alat jujutsu kaisen\n" +
        "• " + prefijo + "alat naruto capitulo 5\n" +
        "• " + prefijo + "alat bleach temporada 2\n\n" +
        "Ado muestra las fichas disponibles para abrirlas en Latanime."
      );
    }

    try {
      const url = new URL("/", BASE);
      url.searchParams.set("s", consulta);
      const $ = await obtenerPagina(url.href);
      let resultados = extraerResultados($, url.href);

      // Si el buscador no ofrece resultados, mostrar el directorio del sitio
      // para que el usuario pueda continuar allí sin inventar coincidencias.
      if (!resultados.length) {
        return enviartexto(
          "《✧》 No encontré coincidencias directas para *" + consulta + "*." +
          "\nPuedes revisar el catálogo completo:\n" + BASE + "/animes"
        );
      }

      const lineas = resultados.map((r, i) =>
        (i + 1) + ". *" + r.titulo + "*\n" + r.href
      );
      const texto = "《✧》 *Resultados de Latanime*\n" +
        "🔎 " + consulta + "\n\n" + lineas.join("\n\n") +
        "\n\n_Abre la ficha para consultar temporadas, episodios y las opciones que publique el sitio._";
      await sock.sendMessage(from, { text: texto }, { quoted: m });
    } catch (error) {
      await enviartexto("《✧》 No pude consultar Latanime: " +
        (error?.message || "error desconocido") +
        "\nInténtalo más tarde: " + BASE);
    }
  }
};
