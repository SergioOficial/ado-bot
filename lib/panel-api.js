/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Panel privado de Ado-Bot: login de usuarios y sesiones HttpOnly.
 * Los secretos viven exclusivamente en el entorno privado del VPS.
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { timingSafeEqual, createHmac, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { inventarioSubbots } from "./inventario-subbots.js";
import { subSesiones } from "./rutas.js";
import { ensureOwner, registerUser, authenticate, getUser, requestTopup, listTopups, decideTopup, staffList, setStaff, listUsers, getLedger, adjustBalance } from "./panel-store.js";
import { getProfile, setProfile, listConversations, getMessages, sendMessage } from "./panel-social-store.js";
import { gameLeaderboard, submitGameScore } from "./panel-games-store.js";
import { generarMusica, procesarWebhookSuno } from "./iamusica.js";

const codigos = new Map();
const limites = new Map();
const intentosLogin = new Map();
const musicCooldowns = new Map();
const musicInFlight = new Set();
const iaMemoriaWeb = new Map();
const DURACION_SESION = 7 * 24 * 60 * 60 * 1000;
const COOKIE = "ado_panel_session";
let servidor = null;

const numeroLimpio = (valor) => String(valor ?? "").replace(/\D/g, "");
const valido = (n) => n.length >= 8 && n.length <= 15 && !/^1\d{14}$/.test(n);

function responder(res, status, data, origin, origenPermitido) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...(origin && origenPermitido.includes(origin) ? {
      "Access-Control-Allow-Origin": origin, "Vary": "Origin",
      "Access-Control-Allow-Headers": "Content-Type, X-Requested-With",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Credentials": "true",
    } : {}),
  });
  res.end(JSON.stringify(data));
}

function comparar(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

async function leerJson(req, maxBytes = 8192) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxBytes) throw Object.assign(new Error("Cuerpo demasiado grande"), { status: 413 });
  }
  if (!raw) return {};
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error("JSON inválido"), { status: 400 }); }
}

function cookie(req) {
  const raw = req.headers.cookie || "";
  const item = raw.split(";").map((v) => v.trim()).find((v) => v.startsWith(COOKIE + "="));
  if (!item) return "";
  try { return decodeURIComponent(item.slice(COOKIE.length + 1)); }
  catch { return ""; }
}

function firmar(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function obtenerSesion(req, secret) {
  const value = cookie(req);
  const punto = value.lastIndexOf(".");
  if (punto < 1) return false;
  const payload = value.slice(0, punto);
  const firma = value.slice(punto + 1);
  if (!comparar(firma, firmar(payload, secret))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.exp > Date.now() && typeof data.user === "string" ? data : null;
  } catch { return false; }
}

function crearCookie(user, secret) {
  const payload = Buffer.from(JSON.stringify({ user, exp: Date.now() + DURACION_SESION, nonce: randomBytes(12).toString("hex") })).toString("base64url");
  return `${COOKIE}=${payload}.${firmar(payload, secret)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DURACION_SESION / 1000}`;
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

async function servirPagina(res, archivo, permitirFrameMismoOrigen = false) {
  try {
    const html = await readFile(new URL(archivo, import.meta.url), "utf8");
    const atmosfera = await readFile(new URL("../web/ado-atmosphere.js", import.meta.url), "utf8").catch(() => "");
    const cierre = html.toLowerCase().lastIndexOf("</body>");
    const pagina = atmosfera && cierre >= 0
      ? html.slice(0, cierre) + "<script>\n" + atmosfera + "\n</script>\n" + html.slice(cierre)
      : html;
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff", "X-Frame-Options": permitirFrameMismoOrigen ? "SAMEORIGIN" : "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    res.end(pagina);
  } catch (error) {
    console.error("⚠️ No se pudo cargar la página web:", error.message);
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end("Página temporalmente no disponible.");
  }
}

export async function iniciarPanelApi() {
  if (servidor) return servidor;
  const sessionSecret = String(process.env.PANEL_SESSION_SECRET || "");
  const loginPassword = String(process.env.PANEL_LOGIN_PASSWORD || "");
  const loginUser = String(process.env.PANEL_LOGIN_USERNAME || "Sergio Dev");
  if (sessionSecret.length < 32 || loginPassword.length < 7) {
    console.log("ℹ️ Panel web desactivado: configura PANEL_SESSION_SECRET (32+ caracteres) y PANEL_LOGIN_PASSWORD (mínimo 7 caracteres).");
    return null;
  }

  await ensureOwner(loginUser, loginPassword);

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
    // Street Reign es una web pública e independiente. Se sirve directamente
    // desde The-Grif, sin pasar por el login, la atmósfera del panel ni sus APIs.
    const url = new URL(req.url || "/", "http://localhost");
    // Aceptar las rutas del panel con o sin barra final. Algunos navegadores,
    // accesos guardados y proxies añaden "/" automáticamente.
    const rutasPanel = new Set(["/login", "/profile", "/wallet", "/staff", "/bots", "/canal", "/ia", "/chats", "/codes"]);
    const rutaSinBarra = url.pathname.replace(/\\/+$/, "") || "/";
    if (rutasPanel.has(rutaSinBarra)) url.pathname = rutaSinBarra;
    if (req.method === "GET" && url.pathname === "/street-reign") {
      res.writeHead(308, { Location: "/street-reign/", "Cache-Control": "public, max-age=300" });
      return res.end();
    }
    if (req.method === "GET" && url.pathname.startsWith("/street-reign/")) {
      const relative = url.pathname.slice("/street-reign/".length) || "index.html";
      const tipos = new Map([
        ["index.html", "text/html; charset=utf-8"],
        ["style.css", "text/css; charset=utf-8"],
        ["game.js", "text/javascript; charset=utf-8"],
        ["game3d.js", "text/javascript; charset=utf-8"],
        ["assets/logo.svg", "image/svg+xml"],
        ["assets/building.svg", "image/svg+xml"],
        ["assets/character.svg", "image/svg+xml"],
        ["assets/health-pack.svg", "image/svg+xml"],
        ["assets/mission-marker.svg", "image/svg+xml"],
        ["assets/palm-tree.svg", "image/svg+xml"],
        ["assets/police-car.svg", "image/svg+xml"],
        ["assets/sports-car.svg", "image/svg+xml"],
        ["assets/store.svg", "image/svg+xml"],
        ["assets/street-light.svg", "image/svg+xml"],
        ["assets/vehicle-sedan.svg", "image/svg+xml"],
      ]);
      const contentType = tipos.get(relative);
      if (!contentType) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
        return res.end("Archivo de Street Reign no encontrado.");
      }
      try {
        // Los archivos se alojan junto al panel: no dependemos de una descarga
        // externa de GitHub en cada visita ni de la conectividad saliente de BotKeep.
        const body = await readFile(new URL("../web/street-reign/" + relative, import.meta.url));
        res.writeHead(200, {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=300, stale-while-revalidate=1800",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "strict-origin-when-cross-origin",
        });
        return res.end(body);
      } catch (error) {
        const missing = error?.code === "ENOENT";
        console.error("⚠️ Street Reign local:", error?.message || error);
        res.writeHead(missing ? 404 : 500, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        return res.end(missing ? "Archivo de Street Reign no encontrado." : "Street Reign no está disponible temporalmente.");
      }
    }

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
        "Access-Control-Allow-Headers": "Content-Type, X-Requested-With",
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Credentials": "true", "Access-Control-Max-Age": "600", Vary: "Origin",
      });
      return res.end();
    }

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return servirPagina(res, "../web/landing.html");
    }
    if (req.method === "GET" && url.pathname === "/ia/") {
      res.writeHead(308, { Location: "/ia", "Cache-Control": "no-store" });
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/musica") {
      res.writeHead(308, { Location: "/ia", "Cache-Control": "no-store" });
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/codes") {
      res.writeHead(302, { Location: "/login", "Cache-Control": "no-store" });
      return res.end();
    }
    // Webhook público de Suno: la notificación completa la espera del SDK.
    // No requiere cookie de usuario porque lo invoca el servidor de Suno.
    if (req.method === "POST" && url.pathname === "/api/suno/webhook") {
      try {
        const payload = await leerJson(req, 512_000);
        procesarWebhookSuno(payload);
        return responder(res, 200, { ok: true }, origin, origenesPermitidos);
      } catch (error) {
        console.error("⚠️ Webhook Suno inválido:", error?.message || error);
        return responder(res, 400, { ok: false, error: "Webhook de Suno inválido." }, origin, origenesPermitidos);
      }
    }
    if (req.method === "GET" && url.pathname === "/chats") {
      return servirPagina(res, "../web/chats.html");
    }
    if (req.method === "GET" && ["/minijuegos", "/snake", "/ajedrez", "/tetris", "/memoria", "/papel", "/generala", "/cerito", "/geometry"].includes(url.pathname)) { if (url.pathname === "/minijuegos") return servirPagina(res, "../web/minijuegos.html"); }
    if (req.method === "GET" && url.pathname === "/game-bridge.js") {
      try {
        const script = await readFile(new URL("../web/game-bridge.js", import.meta.url));
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
        return res.end(script);
      } catch { res.writeHead(503); return res.end("/* bridge unavailable */"); }
    }
    const gamePage = { "/snake": "../juegos/snake.html", "/ajedrez": "../juegos/ajedrez2.html", "/tetris": "../juegos/tetris.html", "/memoria": "../juegos/memoria.html", "/papel": "../juegos/papel.html", "/generala": "../juegos/generala.html", "/cerito": "../juegos/Cerito.html", "/geometry": "../juegos/geo.html", "/juegos/tetris.html": "../juegos/tetris.html", "/juegos/snake.html": "../juegos/snake.html", "/juegos/memoria.html": "../juegos/memoria.html", "/juegos/papel.html": "../juegos/papel.html", "/juegos/generala.html": "../juegos/generala.html", "/juegos/Cerito.html": "../juegos/Cerito.html", "/juegos/ajedrez2.html": "../juegos/ajedrez2.html", "/juegos/geo.html": "../juegos/geo.html" }[url.pathname];
    if (req.method === "GET" && gamePage) return servirPagina(res, gamePage, true);
    if (req.method === "GET" && ["/login", "/profile", "/wallet", "/staff", "/bots", "/canal", "/ia", "/musica", "/codes/"].includes(url.pathname)) {
      return servirPagina(res, "../web/index.html");
    }

    const ip = req.socket.remoteAddress || "unknown";
    const ahora = Date.now();
    const rate = limites.get(ip) || { inicio: ahora, cuenta: 0 };
    if (ahora - rate.inicio > 60_000) { rate.inicio = ahora; rate.cuenta = 0; }
    rate.cuenta += 1;
    limites.set(ip, rate);
    if (rate.cuenta > 120) return responder(res, 429, { ok: false, error: "Demasiadas solicitudes" }, origin, origenesPermitidos);

    try {
      if (req.method === "POST" && url.pathname === "/auth/login") {
        const loginRate = intentosLogin.get(ip) || { inicio: ahora, cuenta: 0 };
        if (ahora - loginRate.inicio > 15 * 60_000) { loginRate.inicio = ahora; loginRate.cuenta = 0; }
        if (loginRate.cuenta >= 8) return responder(res, 429, { ok: false, error: "Demasiados intentos. Espera 15 minutos." }, origin, origenesPermitidos);
        const body = await leerJson(req);
        const account = await authenticate(body.username, body.password);
        if (!account) {
          loginRate.cuenta += 1; intentosLogin.set(ip, loginRate);
          return responder(res, 401, { ok: false, error: "Usuario o contraseña incorrectos." }, origin, origenesPermitidos);
        }
        intentosLogin.delete(ip);
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
          "Set-Cookie": crearCookie(account.id, sessionSecret), "X-Content-Type-Options": "nosniff",
          ...(origin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", Vary: "Origin" } : {}),
        });
        return res.end(JSON.stringify({ ok: true, user: account.username, account }));
      }
      if (req.method === "POST" && url.pathname === "/auth/register") {
        const body = await leerJson(req);
        const account = await registerUser(body.username, body.password);
        res.writeHead(201, { "Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store",
          "Set-Cookie":crearCookie(account.id,sessionSecret), "X-Content-Type-Options":"nosniff",
          ...(origin ? {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true",Vary:"Origin"} : {}) });
        return res.end(JSON.stringify({ok:true,user:account.username,account}));
      }
      if (req.method === "POST" && url.pathname === "/auth/logout") {
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
          "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
          ...(origin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", Vary: "Origin" } : {}),
        });
        return res.end(JSON.stringify({ ok: true }));
      }
      if (req.method === "GET" && url.pathname === "/auth/me") {
        const session = obtenerSesion(req, sessionSecret);
        const account = session ? await getUser(session.user) : null;
        return responder(res, account ? 200 : 401, account ? { ok:true, user:account.username, account } : { ok:false }, origin, origenesPermitidos);
      }

      if (!obtenerSesion(req, sessionSecret)) {
        return responder(res, 401, { ok: false, error: "Inicia sesión para continuar." }, origin, origenesPermitidos);
      }
      const session = obtenerSesion(req, sessionSecret);
      const account = session ? await getUser(session.user) : null;
      if (!account) return responder(res,401,{ok:false,error:"Cuenta no disponible."},origin,origenesPermitidos);
      if (req.method === "GET" && url.pathname === "/api/games/leaderboard") {
        try {
          const ranking = await gameLeaderboard(url.searchParams.get("game"), Number(url.searchParams.get("limit") || 100));
          return responder(res, 200, { ok: true, ...ranking }, origin, origenesPermitidos);
        } catch (error) {
          return responder(res, 400, { ok: false, error: error.message }, origin, origenesPermitidos);
        }
      }
      if (req.method === "POST" && url.pathname === "/api/games/score") {
        try {
          const body = await leerJson(req);
          const result = await submitGameScore(account, body.game, body.score);
          return responder(res, 200, { ok: true, ...result }, origin, origenesPermitidos);
        } catch (error) {
          return responder(res, 400, { ok: false, error: error.message }, origin, origenesPermitidos);
        }
      }
      if (req.method === "POST" && url.pathname === "/api/ia/chat") {
        const body = await leerJson(req, 9_000_000);
        const prompt = String(body.prompt || "").trim().slice(0, 5000);
        const conversationId = String(body.conversationId || "default").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "default";
        const memoryKey = account.id + ":" + conversationId;
        if (body.clear === true) {
          iaMemoriaWeb.delete(memoryKey);
          return responder(res, 200, { ok: true, cleared: true }, origin, origenesPermitidos);
        }
        if (!prompt && !body.image) return responder(res, 400, { ok: false, error: "Escribe un mensaje o adjunta una imagen." }, origin, origenesPermitidos);
        const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
        if (!apiKey) return responder(res, 503, { ok: false, error: "La IA no está configurada. Añade GEMINI_API_KEY en las variables privadas del servidor." }, origin, origenesPermitidos);
        const historial = iaMemoriaWeb.get(memoryKey) || [];
        const contents = historial.map(item => ({ role: item.role, parts: [{ text: item.text }] }));
        const parts = [{ text: prompt || "Describe esta imagen y responde en el idioma del usuario." }];
        if (body.image) {
          const mimeType = String(body.image.mimeType || "");
          const data = String(body.image.data || "");
          if (!/^image\/(png|jpeg|webp|gif)$/.test(mimeType) || !data || data.length > 8_000_000) {
            return responder(res, 400, { ok: false, error: "Imagen no válida o demasiado grande (máximo aproximado 6 MB)." }, origin, origenesPermitidos);
          }
          parts.push({ inlineData: { mimeType, data } });
        }
        contents.push({ role: "user", parts });
        try {
          const modelos = [...new Set([String(process.env.GEMINI_MODEL || "gemini-3.8-flash").trim(), "gemini-3.6-flash", "gemini-3.5-flash-lite"])];
          let answer = "";
          let ultimoError = null;
          for (const model of modelos) {
            try {
              const ai = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ contents, systemInstruction: { parts: [{ text: "Eres Ado, asistente inteligente integrado en Ado-Bot. Responde con claridad, naturalidad y en el mismo idioma del usuario. Puedes analizar imágenes, explicar, traducir y ayudar con ideas. Si te piden crear un sticker o descargar algo, explica cómo hacerlo desde los comandos del bot; no afirmes haber ejecutado acciones que no realizaste." }] }, generationConfig: { temperature: 0.75, maxOutputTokens: 3000 } }),
                signal: AbortSignal.timeout(45000),
              });
              const data = await ai.json().catch(() => ({}));
              if (!ai.ok) {
                const err = new Error(data.error?.message || `Gemini respondió HTTP ${ai.status}`);
                err.status = ai.status;
                throw err;
              }
              answer = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim() || "";
              if (!answer) throw new Error("Gemini no devolvió una respuesta.");
              break;
            } catch (error) {
              ultimoError = error;
              if (![404, 429, 500, 502, 503, 504].includes(error.status)) throw error;
            }
          }
          if (!answer) throw ultimoError || new Error("No hay un modelo Gemini disponible.");
          iaMemoriaWeb.set(memoryKey, [...historial, { role: "user", text: (prompt || "Analiza la imagen adjunta").slice(0, 3000) }, { role: "model", text: answer.slice(0, 5000) }].slice(-12));
          return responder(res, 200, { ok: true, answer }, origin, origenesPermitidos);
        } catch (error) {
          console.error("Error IA web:", error?.message || error);
          return responder(res, 502, { ok: false, error: String(error?.message || "La IA no respondió.").slice(0, 350) }, origin, origenesPermitidos);
        }
      }
      if (req.method === "POST" && url.pathname === "/api/music/generate") {
        const body = await leerJson(req, 12_000);
        const prompt = String(body.prompt || "").trim();
        if (prompt.length < 4 || prompt.length > 3000) {
          return responder(res, 400, { ok: false, error: "Escribe una descripción de 4 a 3000 caracteres." }, origin, origenesPermitidos);
        }
        if (!process.env.SUNO_API_KEY) {
          return responder(res, 503, { ok: false, error: "La función de música no está configurada en el servidor." }, origin, origenesPermitidos);
        }
        const now = Date.now();
        const previous = musicCooldowns.get(account.id) || 0;
        if (now - previous < 90_000) {
          const wait = Math.ceil((90_000 - (now - previous)) / 1000);
          return responder(res, 429, { ok: false, error: `Espera ${wait} segundos antes de crear otra canción.` }, origin, origenesPermitidos);
        }
        if (musicInFlight.has(account.id)) {
          return responder(res, 429, { ok: false, error: "Ya tienes una canción generándose. Espera a que termine." }, origin, origenesPermitidos);
        }
        musicCooldowns.set(account.id, now);
        musicInFlight.add(account.id);
        try {
          const track = await generarMusica(prompt, {
            instrumental: body.instrumental === true,
            style: body.style,
          });
          return responder(res, 200, { ok: true, track }, origin, origenesPermitidos);
        } catch (error) {
          console.error("Error generando música desde el panel:", error?.stack || error);
          return responder(res, 502, { ok: false, error: String(error?.message || "No se pudo generar la canción.").slice(0, 300) }, origin, origenesPermitidos);
        } finally {
          musicInFlight.delete(account.id);
        }
      }
      if (req.method === "GET" && url.pathname === "/api/account")
        return responder(res,200,{ok:true,account,profile:await getProfile(account.id),ledger:await getLedger(account.id)},origin,origenesPermitidos);
      if (req.method === "POST" && url.pathname === "/api/profile") {
        const body = await leerJson(req, 1_500_000);
        return responder(res,200,{ok:true,profile:await setProfile(account.id,body)},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/people") {
        const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0,32);
        const users = await listUsers(), people = [];
        for (const u of users) {
          if (u.id === account.id || (q && !u.username.toLowerCase().includes(q))) continue;
          people.push({id:u.id,username:u.username,role:u.role,profile:await getProfile(u.id)});
          if (people.length >= 30) break;
        }
        return responder(res,200,{ok:true,people},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/conversations")
        return responder(res,200,{ok:true,conversations:await listConversations(account.id,await listUsers())},origin,origenesPermitidos);
      const messagesMatch = url.pathname.match(/^\/api\/messages\/([a-f0-9-]+)$/);
      if (messagesMatch && ["GET","POST"].includes(req.method)) {
        const other = await getUser(messagesMatch[1]);
        if (!other) return responder(res,404,{ok:false,error:"Usuario no encontrado."},origin,origenesPermitidos);
        if (req.method === "GET") return responder(res,200,{ok:true,messages:await getMessages(account.id,other.id)},origin,origenesPermitidos);
        const body = await leerJson(req,1_500_000);
        return responder(res,201,{ok:true,message:await sendMessage(account.id,other.id,body)},origin,origenesPermitidos);
      }
      if (req.method === "POST" && url.pathname === "/api/topups") {
        const item=await requestTopup(account.id,await leerJson(req));
        return responder(res,201,{ok:true,topup:item},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/topups")
        return responder(res,200,{ok:true,topups:await listTopups(account.id,["owner","staff"].includes(account.role))},origin,origenesPermitidos);
      if (req.method === "POST" && /^\/api\/topups\/[a-f0-9-]+\/decision$/.test(url.pathname)) {
        if(!["owner","staff"].includes(account.role))return responder(res,403,{ok:false,error:"Solo el staff puede revisar recargas."},origin,origenesPermitidos);
        const id=url.pathname.split("/")[3],body=await leerJson(req);
        if(!["approved","rejected"].includes(body.decision))return responder(res,400,{ok:false,error:"Decisión inválida."},origin,origenesPermitidos);
        return responder(res,200,{ok:true,topup:await decideTopup(account.id,id,body.decision,body.note)},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/staff") {
        if(account.role!=="owner")return responder(res,403,{ok:false,error:"Solo el propietario puede gestionar el staff."},origin,origenesPermitidos);
        return responder(res,200,{ok:true,staff:await staffList()},origin,origenesPermitidos);
      }
      if (req.method === "POST" && url.pathname === "/api/staff") {
        if(account.role!=="owner")return responder(res,403,{ok:false,error:"Solo el propietario puede gestionar el staff."},origin,origenesPermitidos);
        const body=await leerJson(req);return responder(res,200,{ok:true,member:await setStaff(body.username,body.enabled===true)},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/users") {
        if(account.role!=="owner")return responder(res,403,{ok:false,error:"Solo el propietario puede ver usuarios."},origin,origenesPermitidos);
        return responder(res,200,{ok:true,users:await listUsers()},origin,origenesPermitidos);
      }
      if (req.method === "POST" && url.pathname === "/api/wallet/adjust") {
        if(account.role!=="owner")return responder(res,403,{ok:false,error:"Solo el propietario puede ajustar saldos."},origin,origenesPermitidos);
        const body=await leerJson(req);return responder(res,200,{ok:true,entry:await adjustBalance(account.id,body.userId,body.currency,Number(body.amount),body.reason)},origin,origenesPermitidos);
      }

      const manager = global.nucleo?.subbots;
      const sock = global.nucleo?.obtenerSock?.();
      if (req.method === "GET" && url.pathname === "/api/chats") {
        if (!sock) return responder(res,503,{ok:false,error:"WhatsApp todavía no está conectado."},origin,origenesPermitidos);
        if (typeof sock.groupFetchAllParticipating !== "function") return responder(res,503,{ok:false,error:"Esta versión de Baileys no ofrece la consulta de grupos."},origin,origenesPermitidos);
        const groups = await sock.groupFetchAllParticipating();
        const chats = Object.values(groups || {}).map(g=>({id:g.id,name:g.subject || "Grupo sin nombre",size:g.participants?.length || 0,owner:g.owner || ""})).sort((a,b)=>a.name.localeCompare(b.name));
        return responder(res,200,{ok:true,chats},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/channels") {
        const channels = global.nucleo?.obtenerDb?.()?.canales || {};
        const items = Object.entries(channels).map(([id,v])=>({id,name:v.nombre || "Canal sin nombre",lastSeen:v.ultimo || 0})).sort((a,b)=>b.lastSeen-a.lastSeen);
        return responder(res,200,{ok:true,channels:items},origin,origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/health") {
        return responder(res, 200, { ok: true, whatsapp: sock?.ws?.isOpen ? "online" : "starting" }, origin, origenesPermitidos);
      }
      if (req.method === "GET" && url.pathname === "/api/subbots") {
        limpiarCodigos();
        return responder(res, 200, { ok: true, ...inventario() }, origin, origenesPermitidos);
      }
      const pairMatch = url.pathname.match(/^\/api\/pairing\/(\d{8,15})$/);
      if (req.method === "GET" && pairMatch) {
        const phone = pairMatch[1]; limpiarCodigos();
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
        await manager.startSubbot(sock, `${phone}@s.whatsapp.net`, `${ownerNumber}@s.whatsapp.net`, () => {}, "code", ownerNumber, {
          onPairingCode: async (code) => codigos.set(phone, { status: "code", code, expira: Date.now() + 60_000 }),
        });
        return responder(res, 202, { ok: true, status: "pending" }, origin, origenesPermitidos);
      }
      const actionMatch = url.pathname.match(/^\/api\/subbots\/(\d{8,15})$/);
      if (actionMatch && req.method === "POST") {
        const phone = actionMatch[1];
        if (!sock || !manager) return responder(res, 503, { ok: false, error: "El bot principal aún no está listo" }, origin, origenesPermitidos);
        const body = await leerJson(req);
        if (body.action !== "start") return responder(res, 400, { ok: false, error: "Acción no válida" }, origin, origenesPermitidos);
        await manager.startSubbot(sock, `${phone}@s.whatsapp.net`, `${ownerNumber}@s.whatsapp.net`, () => {}, "sesion", ownerNumber);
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
  servidor.listen(port, host, () => console.log(`🌐 Ado-Bot web + API en http://${host}:${port}${puertoRuntime ? " (puerto asignado por Botkeep)" : ""}`));
  return servidor;
}
export default { iniciarPanelApi };
