/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/* eslint-disable no-control-regex */
import axios from "axios";
import { promisify } from "node:util";
import { execFile as execFileCallback } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const execFile = promisify(execFileCallback);
const MAX_BYTES = 64 * 1024 * 1024;
const HOSTS = [
  "youtube.com", "youtu.be", "youtube-nocookie.com",
  "tiktok.com", "instagram.com", "facebook.com", "fb.watch",
  "fb.com", "spotify.com", "spoti.fi"
];

export function validarEnlaceDescarga(value) {
  let url;
  try { url = new URL(String(value)); } catch { throw new Error("El enlace no es una URL válida."); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Solo se permiten enlaces HTTP/HTTPS.");
  const host = url.hostname.toLowerCase();
  if (!HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
    throw new Error("Este dominio no está admitido para descargas.");
  }
  return url.href;
}


function esYoutube(url) {
  const host = new URL(url).hostname.toLowerCase();
  return ["youtube.com", "youtu.be", "youtube-nocookie.com"].some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
}

function nombreSeguro(value, fallback) {
  return String(value || fallback)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/[\x00-\x1F]/g, "")
    .trim()
    .slice(0, 100) || fallback;
}

async function descargarYoutubeSamplecut(url, mode) {
  if (mode !== "audio") return null;

  const { data } = await axios.post("https://api.samplecut.app/v1/downloads", {
    url,
    format: "mp3",
    response: "url"
  }, {
    headers: {
      "Content-Type": "application/json",
      "X-Client-Name": "Ado-Bot"
    },
    timeout: 210_000,
    maxContentLength: 2 * 1024 * 1024
  });

  if (typeof data?.download_url !== "string") {
    throw new Error(data?.error?.message || "Samplecut no devolvió el enlace del audio.");
  }

  let downloadUrl;
  try { downloadUrl = new URL(data.download_url); }
  catch { throw new Error("Samplecut devolvió un enlace inválido."); }
  if (downloadUrl.protocol !== "https:") {
    throw new Error("Samplecut devolvió un enlace no seguro.");
  }

  const response = await axios.get(downloadUrl.href, {
    responseType: "arraybuffer",
    timeout: 120_000,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES
  });
  const buffer = Buffer.from(response.data);
  if (!buffer.length) throw new Error("Samplecut devolvió un audio vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El audio supera el límite de 64 MB.");

  return {
    buffer,
    fileName: `${nombreSeguro(data.title || data.filename, "audio")}.mp3`,
    mime: "audio/mpeg"
  };
}

async function descargarYoutubePublicApi(url, mode) {
  // Respaldo HTTP para hosting donde no se puede instalar yt-dlp.
  // Este proveedor documenta conversión MP3 sin clave; para MP4 se conserva Aether/yt-dlp.
  if (mode !== "audio") return null;

  const body = new URLSearchParams({ youtube_url: url, quality: "192" });
  const { data } = await axios.post("https://ytmp3.ge/api/convert", body.toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    timeout: 180_000,
    maxContentLength: 2 * 1024 * 1024
  });

  if (!data?.success || typeof data.downloadUrl !== "string") {
    throw new Error(data?.error || "El servicio alternativo no pudo convertir este video.");
  }

  let downloadUrl;
  try { downloadUrl = new URL(data.downloadUrl); }
  catch { throw new Error("El servicio alternativo devolvió un enlace inválido."); }
  if (downloadUrl.protocol !== "https:") {
    throw new Error("El servicio alternativo devolvió un enlace no seguro.");
  }

  const response = await axios.get(downloadUrl.href, {
    responseType: "arraybuffer",
    timeout: 120_000,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES
  });
  const buffer = Buffer.from(response.data);
  if (!buffer.length) throw new Error("El servicio alternativo devolvió un audio vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El audio supera el límite de 64 MB.");

  return {
    buffer,
    fileName: `${nombreSeguro(data.title, "audio")}.mp3`,
    mime: "audio/mpeg"
  };
}

async function descargarYoutubeApi(url, mode) {
  const apiKey = String(process.env.AETHER_API_KEY || "").trim();
  if (!apiKey) return null;

  const endpoint = mode === "audio" ? "/api/ytmp3" : "/api/ytmp4";
  const { data } = await axios.get(`https://aetherapi-i7fc.onrender.com${endpoint}`, {
    params: { query: url, apikey: apiKey },
    timeout: 45_000,
    maxContentLength: 2 * 1024 * 1024
  });

  if (!data?.status || typeof data.download_url !== "string") {
    const detail = typeof data?.message === "string" ? data.message : "La API no devolvió un enlace de descarga.";
    throw new Error(`Aether API: ${detail}`);
  }

  let downloadUrl;
  try {
    downloadUrl = new URL(data.download_url);
  } catch {
    throw new Error("Aether API devolvió una URL de descarga inválida.");
  }
  if (!["http:", "https:"].includes(downloadUrl.protocol)) {
    throw new Error("Aether API devolvió un protocolo de descarga no permitido.");
  }

  const fileResponse = await axios.get(downloadUrl.href, {
    responseType: "arraybuffer",
    timeout: 120_000,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES
  });
  const buffer = Buffer.from(fileResponse.data);
  if (!buffer.length) throw new Error("La API devolvió un archivo vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El archivo supera el límite de 64 MB.");

  const extension = mode === "audio" ? "mp3" : "mp4";
  const fileName = `${nombreSeguro(data.title, mode === "audio" ? "audio" : "video")}.${extension}`;
  return { buffer, fileName, mime: mode === "audio" ? "audio/mpeg" : "video/mp4" };
}

export async function descargarMedia(url, mode = "video") {
  const target = validarEnlaceDescarga(url);
  if (esYoutube(target)) {
    if (mode === "audio") {
      // APIs públicas sin clave ni variables de entorno: se prueban en cascada.
      const providers = [
        ["Samplecut", () => descargarYoutubeSamplecut(target, mode)],
        ["YTMP3", () => descargarYoutubePublicApi(target, mode)]
      ];
      for (const [provider, download] of providers) {
        try {
          const result = await download();
          if (result) return result;
        } catch (error) {
          console.warn(`[descargas] ${provider} no disponible; probando el siguiente servicio:`, error?.message || error);
        }
      }
    }

    // Aether queda como proveedor opcional si el administrador ya configuró una clave.
    if (String(process.env.AETHER_API_KEY || "").trim()) {
      try {
        return await descargarYoutubeApi(target, mode);
      } catch (error) {
        console.warn("[descargas] Aether no disponible; usando yt-dlp:", error?.message || error);
      }
    }
  }
  // Mismo fix que Shin/Levi: hay hosts donde /tmp no es escribible (o se
  // limpia a media descarga). Se usa `bin/.tmp` del proyecto, creándolo si
  // no existe (en un clon limpio `bin/` no viene), y se deja /tmp de reserva.
  const baseTmp = path.join(process.cwd(), "bin", ".tmp");
  let dir;
  try {
    await mkdir(baseTmp, { recursive: true });
    dir = await mkdtemp(path.join(baseTmp, "ado-dl-"));
  } catch {
    dir = await mkdtemp(path.join(os.tmpdir(), "ado-dl-"));
  }
  const output = path.join(dir, "media.%(ext)s");
  const args = [
    "--no-warnings", "--no-playlist", "--no-progress",
    "--max-filesize", "64M", "--socket-timeout", "25",
    "--retries", "2", "--fragment-retries", "2",
    "--print", "after_move:filepath", "-o", output
  ];
  if (mode === "audio") {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "5");
  } else {
    args.push("-f", "best[ext=mp4]/best", "--merge-output-format", "mp4");
  }
  // Cookies opcionales para YouTube: si existe cookies.txt en la raíz, se usan.
  const cookiesPath = path.join(process.cwd(), "cookies.txt");
  if (existsSync(cookiesPath)) {
    args.push("--cookies", cookiesPath, "--js-runtimes", "node");
  }
  args.push("--", target);

  try {
    let result;
    try {
      result = await execFile(process.env.YT_DLP_PATH || "yt-dlp", args, {
        timeout: 180_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true
      });
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new Error("No encuentro yt-dlp en el servidor. Instálalo (pip install -U yt-dlp) y vuelve a intentar.");
      }
      const detail = String(error.stderr || error.message || "falló yt-dlp").trim().slice(-700);
      throw new Error(detail);
    }

    const printed = String(result.stdout || "").trim().split(/\r?\n/).filter(Boolean).at(-1);
    let filePath = printed && path.isAbsolute(printed) ? printed : null;
    if (!filePath) {
      const files = await readdir(dir);
      const file = files.find((name) => name.startsWith("media."));
      if (file) filePath = path.join(dir, file);
    }
    if (!filePath) throw new Error("yt-dlp terminó sin generar un archivo.");
    const buffer = await readFile(filePath);
    if (!buffer.length) throw new Error("La descarga llegó vacía.");
    if (buffer.length > MAX_BYTES) throw new Error("El archivo supera el límite de 64 MB.");
    return { buffer, fileName: path.basename(filePath), mime: mode === "audio" ? "audio/mpeg" : (/\.mp4$/i.test(filePath) ? "video/mp4" : "application/octet-stream") };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
