/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 */
// Caja de herramientas original de Shin, con botones nativos.
// Todo corre en local: sin APIs de pago, sin claves y sin peticiones de red.
import { enviarConBotones, rapido, copiar, enlace } from "../../lib/botones.js";
import { evaluarExpresion, generarClave, convertirUnidad, transformarTexto, inspeccionarEnlace } from "../../lib/herramientas-shin.js";

const GUARDADOS = new Map();
const TTL_MS = 10 * 60 * 1000;

function recordar(chat, texto) {
  const ahora = Date.now();
  for (const [k, v] of GUARDADOS) if (ahora - v.fecha > TTL_MS || GUARDADOS.size > 500) GUARDADOS.delete(k);
  GUARDADOS.set(chat, { texto, fecha: ahora });
}

async function tarjeta(ctx, texto, botones, pie = "Shin-MD · herramientas originales") {
  return enviarConBotones(ctx.sock, ctx.from, { texto, pie, botones, cita: ctx.m });
}

export default {
  command: [
    "shintools", "herramientas", "tools",
    "calc", "calculadora", "calcular",
    "clave", "password", "pass",
    "conv", "convertir", "unidades",
    "codigo", "codificar",
    "urlinfo", "inspeccionar", "analizarurl",
  ],

  execute: async (ctx) => {
    const { comando, args, PREFIX, enviartexto } = ctx;
    const texto = (args || []).join(" ").trim();

    if (comando === "shintools" || comando === "herramientas" || comando === "tools") {
      return tarjeta(ctx,
        `🧰 *Caja de herramientas de Shin*\n\n` +
        `Todo funciona local, sin APIs de pago ni claves:\n` +
        `· *${PREFIX}calc* <cuenta> — calculadora segura\n` +
        `· *${PREFIX}clave* [6-64] [facil|pin] — contraseñas\n` +
        `· *${PREFIX}conv* <número> <de> <a> — unidades\n` +
        `· *${PREFIX}codigo* <texto> — Base64, URL, hex, SHA-256\n` +
        `· *${PREFIX}urlinfo* <enlace> — inspeccionar sin abrir`,
        [rapido("🧮 Calculadora", "calc"), rapido("🔐 Generar clave", "clave"), rapido("📐 Convertir", "conv")]);
    }

    if (comando === "calc" || comando === "calculadora" || comando === "calcular") {
      if (!texto) {
        return tarjeta(ctx,
          `🧮 *Calculadora de Shin*\n\n> ${PREFIX}calc 2 + 3 * (4 - 1)\n> ${PREFIX}calc sqrt(144) + pi\n\n` +
          `Acepta + - * / ^ % paréntesis y sqrt, abs, round, floor, ceil, log, min, max, pow.`,
          [rapido("📦 Herramientas", "shintools"), copiar("📋 Copiar ejemplo", "2 + 3 * (4 - 1)")]);
      }
      let valor;
      try { valor = evaluarExpresion(texto); } catch (e) { return enviartexto(`⚠️ ${e.message}`); }
      const resultado = String(valor);
      return tarjeta(ctx, `🧮 *Resultado*\n\n> \`${texto}\`\n> *${resultado}*`, [
        copiar("📋 Copiar resultado", resultado), rapido("🧮 Otra cuenta", "calc"), rapido("📦 Herramientas", "shintools"),
      ], "Calculadora · Shin-MD");
    }

    if (comando === "clave" || comando === "password" || comando === "pass") {
      const primero = (args || [])[0] || "";
      const longitud = /^\d+$/.test(primero) ? Number(primero) : 20;
      const modo = ((args || [])[1] || (Number.isNaN(longitud) ? primero : "") || "full").toLowerCase();
      const modoValido = ["full", "facil", "pin"].includes(modo) ? modo : "full";
      let clave;
      try { clave = generarClave({ longitud: /^\d+$/.test(primero) ? longitud : 20, modo: modoValido }); }
      catch (e) { return enviartexto(`⚠️ ${e.message}`); }
      return tarjeta(ctx,
        `🔐 *Clave generada* (${clave.length} caracteres · modo ${modoValido})\n\n> \`${clave}\`\n\n_Guárdala en un gestor de contraseñas._`,
        [copiar("📋 Copiar clave", clave), rapido("🔄 Otra clave", `clave ${clave.length} ${modoValido}`), rapido("📦 Herramientas", "shintools")],
        "Generada con crypto.randomInt");
    }

    if (comando === "conv" || comando === "convertir" || comando === "unidades") {
      if ((args || []).length < 3) {
        return tarjeta(ctx,
          `📐 *Conversor de unidades*\n\n> ${PREFIX}conv <número> <de> <a>\n\n` +
          `Ejemplos: ${PREFIX}conv 10 km mi · ${PREFIX}conv 100 C F · ${PREFIX}conv 2 GB MB`,
          [rapido("📦 Herramientas", "shintools"), copiar("📋 Copiar ejemplo", `${PREFIX}conv 10 km mi`)]);
      }
      let r;
      try { r = convertirUnidad(args[0], args[1], args[2]); } catch (e) { return enviartexto(`⚠️ ${e.message}`); }
      const resultado = String(r.valor);
      return tarjeta(ctx, `📐 *${r.categoria}*\n\n> ${args[0]} ${r.desde} = *${resultado} ${r.hasta}*`, [
        copiar("📋 Copiar resultado", `${resultado} ${r.hasta}`), rapido("📐 Otra conversión", "conv"), rapido("📦 Herramientas", "shintools"),
      ], "Conversor · Shin-MD");
    }

    if (comando === "codigo" || comando === "codificar") {
      const modos = ["b64", "unb64", "url", "unurl", "hex", "unhex", "invertir", "sha256", "stats"];
      const primer = ((args || [])[0] || "").toLowerCase();
      const directo = modos.includes(primer);
      const contenido = directo ? (args || []).slice(1).join(" ") : texto;
      const modo = directo ? primer : "b64";
      if (!contenido) {
        const guardado = GUARDADOS.get(ctx.from);
        if (guardado) {
          return tarjeta(ctx, `🔤 *Texto guardado* (${guardado.texto.length} caracteres)\n\n> ${guardado.texto.slice(0, 300)}\n\nElige la transformación:`,
            [rapido("📦 Base64", "codigo:b64"), rapido("🔗 URL", "codigo:url"), rapido("🔢 SHA-256", "codigo:sha256")],
            "Caduca en 10 min · todo local");
        }
        return tarjeta(ctx,
          `🔤 *Caja de texto de Shin*\n\n> ${PREFIX}codigo <texto> → botones\n> ${PREFIX}codigo b64 <texto> → directo\n\nModos: ${modos.join(", ")}.`,
          [rapido("📦 Herramientas", "shintools"), copiar("📋 Copiar ejemplo", `${PREFIX}codigo hola shin`)]);
      }
      if (contenido.length > 2000) return enviartexto("⚠️ El texto pasa de 2000 caracteres.");
      if (!directo) recordar(ctx.from, contenido);
      let r;
      try { r = transformarTexto(contenido, modo); } catch (e) { return enviartexto(`⚠️ ${e.message}`); }
      return tarjeta(ctx, `🔤 *${r.titulo}*\n\n\`\`\`${r.resultado.slice(0, 1800)}\`\`\``, [
        copiar("📋 Copiar resultado", r.resultado.slice(0, 4000)), rapido("🔄 Otra transformación", "codigo"), rapido("📦 Herramientas", "shintools"),
      ], "Procesado localmente · Shin-MD");
    }

    if (comando === "urlinfo" || comando === "inspeccionar" || comando === "analizarurl") {
      if (!texto) {
        return tarjeta(ctx,
          `🔎 *Inspector de enlaces*\n\n> ${PREFIX}urlinfo https://ejemplo.com/ruta?a=1\n\n` +
          `Muestra dominio, puerto y parámetros **sin descargar nada**, y avisa si lleva credenciales o apunta a una red interna.`,
          [rapido("📦 Herramientas", "shintools")], "Cero peticiones de red");
      }
      const enlaceOriginal = texto.split(/\s+/)[0];
      const r = inspeccionarEnlace(enlaceOriginal);
      if (!r.valido) return enviartexto(`⚠️ ${r.motivo}`);
      const cuerpo =
        `🔎 *Análisis del enlace*\n\n· *Protocolo:* ${r.protocolo}\n· *Dominio:* ${r.host}\n` +
        `· *Puerto:* ${r.puerto}\n· *Ruta:* ${r.ruta.slice(0, 200)}\n` +
        `· *Parámetros:* ${r.parametros.length ? r.parametros.slice(0, 12).join(", ") : "ninguno"}\n` +
        (r.avisos.length ? `\n⚠️ *Avisos:*\n${r.avisos.map((a) => "· " + a).join("\n")}` : `\n✅ Sin avisos evidentes.`);
      const botones = [copiar("📋 Copiar dominio", r.host)];
      if (!r.ipPrivada && !r.credenciales) botones.push(enlace("🌐 Abrir enlace", enlaceOriginal));
      botones.push(rapido("📦 Herramientas", "shintools"));
      return tarjeta(ctx, cuerpo, botones, "No se hizo ninguna petición");
    }
  },
};
