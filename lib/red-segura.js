/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * lib/red-segura.js — pedir una URL sin abrirle la puerta de casa al que la pide.
 *
 * Un comando que hace `fetch(url)` con lo que llega por WhatsApp es un SSRF con
 * ruedas: `http://127.0.0.1:8080`, `http://192.168.1.1`, `http://169.254.169.254`
 * (metadatos de la nube, que en AWS regalan credenciales) o un dominio público
 * que RESUELVE a una IP privada. Y el truco de siempre: un `302` desde un
 * dominio legítimo hacia `127.0.0.1`.
 *
 * Cuatro capas:
 *   1. Solo http y https.
 *   2. Se rechazan las IP privadas, loopback, enlace local, CGNAT y multicast.
 *   3. Se resuelve el DNS y se comprueba cada IP de destino.
 *   4. No se siguen redirecciones.
 */

import { lookup } from "node:dns/promises";
import { isIP, BlockList } from "node:net";
import http from "node:http";
import https from "node:https";

export const MAX_DESCARGA = 5 * 1024 * 1024; // 5 MB
export const PLAZO_MS = 20_000;

// Corrección de Roxi: BlockList interpreta también IPv4 mapeadas en IPv6
// (incluida la forma hexadecimal) y el rango completo fe80::/10.
const bloqueadas = new BlockList();
for (const [ip, bits] of [["0.0.0.0",8],["10.0.0.0",8],["127.0.0.0",8],
  ["169.254.0.0",16],["172.16.0.0",12],["192.168.0.0",16],
  ["100.64.0.0",10],["192.0.0.0",24],["192.0.2.0",24],
  ["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],
  ["224.0.0.0",4],["240.0.0.0",4]]) bloqueadas.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [["::",128],["::1",128],["fe80::",10],
  ["fc00::",7],["ff00::",8],["2001:db8::",32]]) bloqueadas.addSubnet(ip, bits, "ipv6");

export function ipv4Privada(ip) {
  return isIP(ip) !== 4 || bloqueadas.check(ip, "ipv4");
}
export function ipv6Privada(ip) {
  const limpia = String(ip).toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  return isIP(limpia) !== 6 || bloqueadas.check(limpia, "ipv6");
}
export function ipPrivada(ip) {
  const familia = isIP(ip);
  return familia === 4 ? ipv4Privada(ip) : familia === 6 ? ipv6Privada(ip) : true;
}

/**
 * Valida la URL. Lanza con un motivo en castellano si no se puede usar.
 * @param {string} cruda
 * @param {(host:string)=>Promise<string[]>} [resolver] para las pruebas
 * @returns {Promise<URL>}
 */
async function validarYResolver(cruda, resolver = resolverDNS) {
  let u;
  try { u = new URL(String(cruda).trim()); }
  catch { throw new Error("Ese enlace no se entiende."); }
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Solo se pueden pedir enlaces http o https.");
  if (u.username || u.password) throw new Error("Ese enlace lleva usuario y contraseña dentro: no lo voy a abrir.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (ipPrivada(host)) throw new Error("Esa dirección es de la red interna del servidor.");
    return { u, ips: [host] };
  }
  const ips = await resolver(host);
  if (!Array.isArray(ips) || !ips.length) throw new Error("Ese dominio no resuelve a ninguna dirección.");
  for (const ip of ips) {
    if (ipPrivada(ip)) throw new Error("Ese dominio apunta a una dirección interna del servidor.");
  }
  return { u, ips };
}

export async function validarURL(cruda, resolver = resolverDNS) {
  return (await validarYResolver(cruda, resolver)).u;
}

/** Resuelve todas las direcciones de un nombre. */
export async function resolverDNS(host) {
  try {
    const lista = await lookup(host, { all: true });
    return lista.map((l) => l.address);
  } catch {
    return [];
  }
}

/**
 * Pide la URL con las protecciones puestas.
 * Devuelve `{ buffer, tipo, estado, url }`.
 */
export async function pedirSeguro(cruda, { max = MAX_DESCARGA, plazo = PLAZO_MS, resolver, permitirRedireccion = false, headers = {} } = {}) {
  const { u, ips } = await validarYResolver(cruda, resolver);
  const direcciones = ips.map((address) => ({ address, family: isIP(address) }));
  // El DNS validado se pasa al socket: no se hace una segunda resolución que
  // pueda cambiar a una IP interna. Se mantiene el hostname original para TLS.
  const lookupFijo = (_host, options, callback) => {
    const familia = typeof options === "object" ? options.family : options;
    const candidatas = familia ? direcciones.filter((d) => d.family === familia) : direcciones;
    if (!candidatas.length) return callback(new Error("No hay dirección para la familia solicitada"));
    if (typeof options === "object" && options.all) return callback(null, candidatas);
    return callback(null, candidatas[0].address, candidatas[0].family);
  };
  const cliente = u.protocol === "https:" ? https : http;
  return await new Promise((resolve, reject) => {
    const peticion = cliente.get(u, {
      lookup: lookupFijo,
      signal: AbortSignal.timeout(plazo),
      headers: { "user-agent": "riokuroxi (+https://github.com/riokuroxi-svg)", ...headers },
    }, async (respuesta) => {
      try {
        const estado = respuesta.statusCode || 0;
        const ubicacion = respuesta.headers.location || "";
        if (estado >= 300 && estado < 400) {
          respuesta.resume();
          if (!permitirRedireccion) throw new Error(`Ese enlace redirige a ${ubicacion || "(sin destino)"}. Pídemelo directamente si confías en él.`);
          return resolve({ buffer: Buffer.alloc(0), tipo: "", estado, url: u.toString(), ubicacion });
        }
        const largo = Number(respuesta.headers["content-length"] || 0);
        if (largo > max) { respuesta.destroy(); throw new Error(`Ese archivo pesa ${(largo / 1048576).toFixed(1)} MB y el máximo son ${max / 1048576} MB.`); }
        const trozos = []; let total = 0;
        for await (const trozo of respuesta) {
          total += trozo.length;
          if (total > max) { respuesta.destroy(); throw new Error(`Ese archivo pasa de ${max / 1048576} MB: no lo voy a bajar entero.`); }
          trozos.push(trozo);
        }
        resolve({ buffer: Buffer.concat(trozos), tipo: respuesta.headers["content-type"] || "", estado, url: u.toString(), ubicacion });
      } catch (error) { reject(error); }
    });
    peticion.on("error", reject);
  });
}
