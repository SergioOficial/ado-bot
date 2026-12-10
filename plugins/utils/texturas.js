/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/* eslint-disable no-control-regex */
import axios from "axios";

const API = "https://ambientcg.com/api/v2/full_json";
const SITE = "https://ambientcg.com";
const MAX_RESULTS = 6;
const MAX_DOWNLOAD = 28 * 1024 * 1024;
const TIMEOUT = 25_000;
const FORMATS = ["1K-JPG", "2K-JPG", "1K-PNG", "2K-PNG"];

function prefijoDe(config) {
  return Array.isArray(config?.prefix) ? String(config.prefix[0] || ".")
    : typeof config?.prefix === "string" ? config.prefix : ".";
}

function textoSeguro(value, max = 100) {
  return String(value ?? "").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function normalizarResultados(data) {
  const assets = Array.isArray(data?.foundAssets) ? data.foundAssets : [];
  return assets.map((asset) => {
    const id = textoSeguro(asset?.assetId, 50);
    const name = textoSeguro(asset?.displayName || asset?.assetId, 90);
    const tags = Array.isArray(asset?.tags) ? asset.tags.map((tag) => textoSeguro(tag, 30)).filter(Boolean).slice(0, 6) : [];
    const page = typeof asset?.url === "string" && /^https:\/\//i.test(asset.url)
      ? asset.url : `${SITE}/view/?id=${encodeURIComponent(id)}`;
    const categories = asset?.downloadFolders?.default?.downloadFiletypeCategories || {};
    const zip = categories.zip?.downloads;
    const downloads = Array.isArray(zip) ? zip : [];
    return { id, name, tags, page, downloads };
  }).filter((asset) => asset.id);
}

function encontrarDescarga(asset, format) {
  const downloads = Array.isArray(asset?.downloads) ? asset.downloads : [];
  const preferred = downloads.find((item) => String(item?.attribute || "").toUpperCase() === format);
  const chosen = preferred || downloads.find((item) => /^1K-JPG$/i.test(String(item?.attribute || ""))) || downloads[0];
  if (!chosen) return null;
  const link = chosen.downloadLink || chosen.rawLink;
  if (typeof link !== "string") return null;
  let parsed;
  try { parsed = new URL(link); } catch { return null; }
  if (parsed.protocol !== "https:" || !/(^|\.)ambientcg\.com$/i.test(parsed.hostname)) return null;
  return { url: parsed.href, attribute: textoSeguro(chosen.attribute || format, 20) };
}

export function ayudaTexturas(prefijo = ".") {
  return [
    "🧱 *ADO · BUSCADOR DE TEXTURAS*",
    "",
    `➤ ${prefijo}texturas <búsqueda> — buscar materiales PBR`,
    `➤ ${prefijo}texturas descargar <ID> — descargar el ZIP`,
    `➤ ${prefijo}texturas descargar <ID> 2K-JPG — elegir resolución`,
    "",
    "*Ejemplos:*",
    `${prefijo}texturas grass`,
    `${prefijo}texturas rock`,
    `${prefijo}texturas wood`,
    `${prefijo}texturas descargar Ground037 2K-JPG`,
    "",
    "Fuentes: ambientCG · CC0 1.0",
    "Incluye materiales PBR para suelo, rocas, madera, metal, paredes y más."
  ].join("\n");
}

async function buscar(query) {
  const response = await axios.get(API, {
    params: { type: "Material", q: query, limit: MAX_RESULTS, sort: "Popular", include: "downloadData,tagData,displayData" },
    timeout: TIMEOUT,
    maxContentLength: 4 * 1024 * 1024,
    headers: { "User-Agent": "ADO-Bot/3.7 texture-search" }
  });
  return normalizarResultados(response.data);
}

async function buscarPorId(id) {
  const response = await axios.get(API, {
    params: { type: "Material", id, limit: 1, include: "downloadData,tagData,displayData" },
    timeout: TIMEOUT,
    maxContentLength: 2 * 1024 * 1024,
    headers: { "User-Agent": "ADO-Bot/3.7 texture-search" }
  });
  return normalizarResultados(response.data)[0] || null;
}

async function descargar(url) {
  const response = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 120_000,
    maxContentLength: MAX_DOWNLOAD,
    maxBodyLength: MAX_DOWNLOAD,
    headers: { "User-Agent": "ADO-Bot/3.7 texture-download" }
  });
  const buffer = Buffer.from(response.data);
  if (!buffer.length) throw new Error("El proveedor devolvió un archivo vacío.");
  if (buffer.length > MAX_DOWNLOAD) throw new Error("El ZIP supera el límite de 28 MB.");
  return buffer;
}

export default {
  command: ["texturas", "textura", "pbr"],
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, config } = ctx;
    const prefix = prefijoDe(config);
    if (!args.length || ["ayuda", "help"].includes(String(args[0]).toLowerCase())) {
      return enviartexto(ayudaTexturas(prefix));
    }

    const sub = String(args[0]).toLowerCase();
    if (sub === "descargar" || sub === "download") {
      const id = textoSeguro(args[1], 50);
      if (!/^[A-Za-z0-9_-]{2,50}$/.test(id)) {
        return enviartexto(`❌ Uso: ${prefix}texturas descargar <ID> [1K-JPG|2K-JPG|1K-PNG|2K-PNG]`);
      }
      const format = String(args[2] || "1K-JPG").toUpperCase();
      if (!FORMATS.includes(format)) {
        return enviartexto("❌ Resolución no válida. Usa: 1K-JPG, 2K-JPG, 1K-PNG o 2K-PNG.");
      }
      await sock.sendMessage(from, { react: { text: "📥", key: m.key } }).catch(() => {});
      try {
        const asset = await buscarPorId(id);
        if (!asset) throw new Error("No encontré ese ID en ambientCG.");
        const file = encontrarDescarga(asset, format);
        if (!file) throw new Error("Ese material no ofrece un ZIP compatible.");
        const buffer = await descargar(file.url);
        await sock.sendMessage(from, {
          document: buffer,
          mimetype: "application/zip",
          fileName: `${asset.id}_${file.attribute}.zip`,
          caption: `✅ *Textura descargada*\n> ${asset.name}\n> Formato: ${file.attribute}\n> Tamaño: ${(buffer.length / 1048576).toFixed(1)} MB\n\nLicencia: CC0 1.0 · ambientCG`
        }, { quoted: m });
        await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
      } catch (error) {
        await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
        return enviartexto(`❌ No pude descargar la textura: ${textoSeguro(error?.message || error, 180)}`);
      }
      return;
    }

    const query = args.join(" ").trim();
    if (query.length < 2) return enviartexto(`Escribe qué textura buscas. Ejemplo: ${prefix}texturas grass`);
    await sock.sendMessage(from, { react: { text: "🔎", key: m.key } }).catch(() => {});
    try {
      const results = await buscar(query);
      if (!results.length) throw new Error("No encontré materiales con esos términos.");
      const lines = results.map((asset, index) => {
        const tags = asset.tags.length ? `\n   _${asset.tags.join(", ")}_` : "";
        return `* ${index + 1}. ${asset.name}\n   ID: ${asset.id}${tags}\n   ${asset.page}\n   Descargar: ${prefix}texturas descargar ${asset.id}`;
      });
      await enviartexto(`🧱 *TEXTURAS ENCONTRADAS*\n\n${lines.join("\n\n")}\n\n_Fuente: ambientCG · CC0 1.0_`);
      await sock.sendMessage(from, { react: { text: "✅", key: m.key } }).catch(() => {});
    } catch (error) {
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
      return enviartexto(`❌ Error buscando texturas: ${textoSeguro(error?.message || error, 180)}`);
    }
  }
};
