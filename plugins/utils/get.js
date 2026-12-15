/**
 * Ado-Bot — .get <url>
 * Descarga una URL pública y devuelve el archivo con información.
 * La petición conserva las protecciones anti-SSRF de lib/red-segura.js.
 */
import { pedirSeguro, MAX_DESCARGA } from "../../lib/red-segura.js";

function nombreDeArchivo(url, tipo) {
  const ruta = new URL(url).pathname;
  const ultimo = ruta.split("/").filter(Boolean).pop();
  if (ultimo && /\.[a-z0-9]{1,8}$/i.test(ultimo)) {
    try { return decodeURIComponent(ultimo).replace(/[^\w. -]/g, "_").slice(0, 100); }
    catch { return "archivo.bin"; }
  }
  const mime = String(tipo).split(";")[0].trim().toLowerCase();
  const extensiones = {
    "application/pdf": "pdf",
    "application/json": "json",
    "application/zip": "zip",
    "application/xml": "xml",
    "text/plain": "txt",
    "text/html": "html",
    "text/css": "css",
    "text/javascript": "js",
    "application/javascript": "js",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "audio/mpeg": "mp3",
    "audio/ogg": "ogg",
    "video/mp4": "mp4",
  };
  return `archivo.${extensiones[mime] || "bin"}`;
}

function bytesLegibles(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

export default {
  command: ["get", "fetch", "pedir"],
  description: "Descarga archivos de enlaces públicos y muestra sus datos.",
  execute: async (ctx) => {
    const { sock, from, m, args, enviartexto, PREFIX } = ctx;
    const enlace = (args || []).join(" ").trim();

    if (!enlace) {
      return enviartexto(
        `《✧》 *Descargar un enlace*\n\n` +
        `Uso: *${PREFIX}get <url>*\n` +
        `Ejemplo: *${PREFIX}get https://ejemplo.com/archivo.pdf*\n` +
        `Acepta imágenes, documentos, audio, vídeo, ZIP, JSON y otros archivos públicos.\n` +
        `Límite: *${MAX_DESCARGA / 1048576} MB*.\n` +
        `No acepta enlaces a redes privadas ni redirecciones.`
      );
    }

    await sock.sendMessage(from, { react: { text: "⏳", key: m.key } }).catch(() => {});

    try {
      const { buffer, tipo, estado, url } = await pedirSeguro(enlace);
      const destino = new URL(url);
      const mime = String(tipo || "application/octet-stream").split(";")[0].trim();
      const archivo = nombreDeArchivo(url, mime);
      const info = [
        "《⊛》 *Descarga completada*\n\n",
        `🌐 *Servidor:* ${destino.host}\n`,
        `📄 *Archivo:* ${archivo}\n`,
        `🧩 *Tipo:* ${mime}\n`,
        `📦 *Tamaño:* ${bytesLegibles(buffer.length)}\n`,
        `📡 *HTTP:* ${estado}\n\n`,
        `> *Enlace:* ${url}`,
      ].join("\\n");

      if (mime.startsWith("image/")) {
        return sock.sendMessage(from, {
          image: buffer,
          caption: info,
        }, { quoted: m });
      }

      return sock.sendMessage(from, {
        document: buffer,
        mimetype: mime,
        fileName: archivo,
        caption: info,
      }, { quoted: m });
    } catch (err) {
      await sock.sendMessage(from, { react: { text: "❌", key: m.key } }).catch(() => {});
      return enviartexto(
        `🚫 *No se pudo descargar*\n${err.message}\n\n` +
        `> Límite por descarga: ${MAX_DESCARGA / 1048576} MB.`
      );
    }
  },
};
