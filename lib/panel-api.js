/**
 * API privada y páginas públicas del panel de sub-bots.
 * Compatible con Botkeep: escucha en 0.0.0.0 y usa SERVER_PORT del runtime.
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { inventarioSubbots } from "./inventario-subbots.js";
import { subSesiones } from "./rutas.js";

const codigos = new Map();
const limites = new Map();
let servidor = null;

const numeroLimpio = (valor) => String(valor ?? "").replace(/\D/g, "");
const valido = (n) => n.length >= 8 && n.length <= 15 && !/^1\d{14}$/.test(n);

function responder(res, status, data, origin, origenPermitido) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...(origin && origenPermitido.includes(origin) ? {
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    } : {}),
  });
  res.end(JSON.stringify(data));
}

function compararToken(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

async function leerJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8192) throw Object.assign(new Error("Cuerpo demasiado grande"), { status: 413 });
  }
  if (!raw) return {};
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error("JSON inválido"), { status: 400 }); }
}

function inventario() {
  const manager = global.nucleo?.subbots;
  const resumen = manager?.resumen?.() || {};
  let vinculadas = [];
  try { vinculadas = subSesiones(); } catch {}
  return inventarioSubbots({ resumen, vinculadas });
}

function limpiarCodigos() {
  const ahora = Date.now();
  for (const [numero, dato] of codigos) if (dato.expira < ahora) codigos.delete(numero);
}

async function servirPagina(res, archivo) {
  try {
    const html = await readFile(new URL(archivo, import.meta.url));
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    res.end(html);
  } catch (error) {
    console.error("⚠️ No se pudo cargar la página web:", error.message);
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end("Página temporalmente no disponible.");
  }
}

export function iniciarPanelApi() {
  if (servidor) return servidor;
  const token = String(process.env.PANEL_API_TOKEN || "");
  if (token.length < 32) {
    console.log("ℹ️ Panel web desactivado: define PANEL_API_TOKEN (mínimo 32 caracteres).");
    return null;
  }

  const puertoRuntime = process.env.SERVER_PORT || process.env.PORT;
  const host = puertoRuntime ? "0.0.0.0" : (process.env.PANEL_API_HOST || "127.0.0.1");
  const port = Number(puertoRuntime || process.env.PANEL_API_PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("❌ Panel web desactivado: el puerto configurado no es válido.");
    return null;
  }

  const origenesPermitidos = String(process.env.PANEL_CORS_ORIGIN || "")
    .split(",").map((item) => item.trim()).filter(Boolean);
  const ownerNumber = numeroLimpio(process.env.PANEL_OWNER_NUMBER || config.ownerNumber);
  if (!valido(ownerNumber)) {
    console.error("❌ Panel web desactivado: PANEL_OWNER_NUMBER no es válido.");
    return null;
  }

  servidor = http.createServer(async (req, res) => {
    const origin = req.headers.origin || "";
    if (origin && !origenesPermitidos.includes(origin)) {
      return responder(res, 403, { ok: false, error: "Origen no permitido" }, origin, origenesPermitidos);
    }
    if (req.method === "OPTIONS") {
      if (!origin || !origenesPermitidos.includes(origin)) {
        return responder(res, 403, { ok: false, error: "Origen no permitido" }, origin, origenesPermitidos);
      }
      res.writeHead(204, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      });
      return res.end();
    }

    const url = new URL(req.url || "/", "http://localhost");

    // Las páginas públicas no necesitan token; todas las rutas /api sí.
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return servirPagina(res, "../web/landing.html");
    }
    if (req.method === "GET" && (url.pathname === "/codes" || url.pathname === "/codes/")) {
      return servirPagina(res, "../web/index.html");
    }

    const ip = req.socket.remoteAddress || "unknown";
    const ahora = Date.now();
    const rate = limites.get(ip) || { inicio: ahora, cuenta: 0 };
    if (ahora - rate.inicio > 60_000) { rate.inicio = ahora; rate.cuenta = 0; }
    rate.cuenta += 1;
    limites.set(ip, rate);
    if (rate.cuenta > 120) return responder(res, 429, { ok: false, error: "Demasiadas solicitudes" }, origin, origenesPermitidos);

    if (!compararToken(req.headers.authorization?.replace(/^Bearer\s+/i, ""), token)) {
      return responder(res, 401, { ok: false, error: "No autorizado" }, origin, origenesPermitidos);
    }

    const manager = global.nucleo?.subbots;
    const sock = global.nucleo?.obtenerSock?.();
    try {
      if (req.method === "GET" && url.pathname === "/api/health") {
        return responder(res, 200, { ok: true, whatsapp: sock?.ws?.isOpen ? "online" : "starting" }, origin, origenesPermitidos);
      }

      if (req.method === "GET" && url.pathname === "/api/subbots") {
        limpiarCodigos();
        const data = inventario();
        return responder(res, 200, { ok: true, ...data }, origin, origenesPermitidos);
      }

      const pairMatch = url.pathname.match(/^\/api\/pairing\/(\d{8,15})$/);
      if (req.method === "GET" && pairMatch) {
        const phone = pairMatch[1];
        limpiarCodigos();
        const item = codigos.get(phone);
        const fila = inventario().filas.find((f) => f.numero === phone);
        if (fila?.estado === "conectado") return responder(res, 200, { ok: true, status: "connected" }, origin, origenesPermitidos);
        if (item) return responder(res, 200, { ok: true, ...item }, origin, origenesPermitidos);
        return responder(res, 200, { ok: true, status: "pending" }, origin, origenesPermitidos);
      }

      if (req.method === "POST" && url.pathname === "/api/subbots/pair") {
        const body = await leerJson(req);
        const phone = numeroLimpio(body.phone);
        if (!valido(phone)) return responder(res, 400, { ok: false, error: "Número internacional inválido" }, origin, origenesPermitidos);
        if (!sock || !manager) return responder(res, 503, { ok: false, error: "El bot principal aún no está listo" }, origin, origenesPermitidos);
        const actual = inventario().filas.find((f) => f.numero === phone);
        if (actual?.estado === "conectado") return responder(res, 200, { ok: true, status: "connected" }, origin, origenesPermitidos);
        codigos.set(phone, { status: "pending", expira: Date.now() + 150_000 });
        await manager.startSubbot(
          sock,
          `${phone}@s.whatsapp.net`,
          `${ownerNumber}@s.whatsapp.net`,
          () => {},
          "code",
          ownerNumber,
          { onPairingCode: async (code) => codigos.set(phone, { status: "code", code, expira: Date.now() + 60_000 }) },
        );
        return responder(res, 202, { ok: true, status: "pending" }, origin, origenesPermitidos);
      }

      const actionMatch = url.pathname.match(/^\/api\/subbots\/(\d{8,15})$/);
      if (actionMatch && req.method === "POST") {
        const phone = actionMatch[1];
        if (!sock || !manager) return responder(res, 503, { ok: false, error: "El bot principal aún no está listo" }, origin, origenesPermitidos);
        const body = await leerJson(req);
        if (body.action !== "start") return responder(res, 400, { ok: false, error: "Acción no válida" }, origin, origenesPermitidos);
        await manager.startSubbot(
          sock,
          `${phone}@s.whatsapp.net`,
          `${ownerNumber}@s.whatsapp.net`,
          () => {},
          "sesion",
          ownerNumber,
        );
        return responder(res, 202, { ok: true, message: "Inicio solicitado" }, origin, origenesPermitidos);
      }

      if (actionMatch && req.method === "DELETE") {
        const phone = actionMatch[1];
        if (!manager) return responder(res, 503, { ok: false, error: "Gestor de sub-bots no disponible" }, origin, origenesPermitidos);
        const eliminado = await manager.stopSubbot(phone);
        codigos.delete(phone);
        return responder(res, eliminado ? 200 : 404, { ok: eliminado, message: eliminado ? "Sub-bot detenido y sesión eliminada" : "No se encontró una sesión activa" }, origin, origenesPermitidos);
      }

      return responder(res, 404, { ok: false, error: "Ruta no encontrada" }, origin, origenesPermitidos);
    } catch (error) {
      console.error("⚠️ Panel API:", error?.stack || error);
      return responder(res, Number(error?.status) || 500, { ok: false, error: Number(error?.status) ? error.message : "Error interno" }, origin, origenesPermitidos);
    }
  });

  servidor.on("error", (error) => console.error("❌ Panel API:", error.message));
  servidor.listen(port, host, () => {
    console.log(`🌐 Ado-Bot web + API en http://${host}:${port}${puertoRuntime ? " (puerto asignado por Botkeep)" : ""}`);
  });
  return servidor;
}

export default { iniciarPanelApi };
