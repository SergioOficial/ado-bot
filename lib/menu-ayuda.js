/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * lib/menu-ayuda.js — la guía rápida del menú y las marcas de cada comando.
 *
 * La guía es la de Shin-MD, tal cual la escribió su autor (mismos símbolos y
 * mismo texto). Las marcas no se ponen a mano: se leen de los plugins ya
 * cargados, así que un comando solo lleva Ⓓ si de verdad es de dueño y Ⓐ si de
 * verdad pide administrador. Si un comando no declara nada, no lleva marca; no
 * se inventa una.
 */

/** La guía rápida, palabra por palabra como en Shin-MD. */
export const LEYENDA = `〔 🔖 GUÍA RÁPIDA 〕

―――――――◆
│ Ⓓ Dueño • Ⓟ Premium • Ⓐ Admin
│ Ⓖ Grupos • Ⓛ Límite
―――――――◆

Para ver una categoría completa, pásale su nombre al comando de menú.`;

/** Atribución discreta de la base portada; el canal de Ado es independiente. */
export const CREDITO = `Base: Shin-MD · mensajería multidispositivo
github.com/riokuroxi-svg/Shin-MD`;

/** Qué marca lleva un plugin según lo que declara (o ninguna). */
export function marcaDe(plugin) {
  if (!plugin) return "";
  if (plugin.isOwner) return "Ⓓ";
  if (plugin.isAdmin) return "Ⓐ";
  if (plugin.isPremium) return "Ⓟ";
  return "";
}

/**
 * Pone la marca delante de cada comando que aparezca en el texto.
 *
 * @param {string} texto      el menú ya escrito
 * @param {string} prefijo    el prefijo en uso (ej. ".")
 * @param {Map}    comandos   el mapa de pluginLoader (nombre → plugin)
 * @returns {string}
 */
export function marcar(texto, prefijo, comandos) {
  if (!texto || !comandos || !comandos.size) return texto;
  const escapar = (valor) => valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nombres = [...comandos.keys()].sort((a, b) => b.length - a.length);
  const patron = new RegExp(
    `${escapar(prefijo)}(${nombres.map(escapar).join("|")})(?![\\wáéíóúñ])`,
    "gi"
  );
  return texto.replace(patron, (todo, nombre) => {
    const plugin = comandos.get(String(nombre).toLowerCase());
    const marca = marcaDe(plugin);
    return marca ? `${marca} ${todo}` : todo;
  });
}

export const CATEGORIAS = [
  { carpeta: "economia", titulo: "Economía", emoji: "🎁", descripcion: "Gana, apuesta y guarda coins con tus amigos." },
  { carpeta: "rpg", titulo: "RPG", emoji: "⚔️", descripcion: "Oficios, recursos y clases de aventurero." },
  { carpeta: "rpg", titulo: "Mascotas", emoji: "🐾", descripcion: "Adopta, cuida y pelea con tu mascota.", solo: ["adoptar", "animal", "mascotas", "listamascotas", "nombrar", "acariciar", "alimentar", "pasear", "animaltop", "pelear", "atacar", "cambiar", "huir", "capturar", "petactivo", "jugar", "entrenar", "descansar", "banar", "cepillar", "limpiar", "beber", "premiar", "dormir", "despertar", "curar", "revisar", "correr", "nadar", "buscar", "traer", "esconder", "cantar", "bailar", "foto", "proteger", "mimar", "cocinar"] },
  { carpeta: "pokemon", titulo: "Pokémon", emoji: "⚡", descripcion: "Explora, captura, cuida, entrena y combate con más de 1.000 Pokémon." },
  { carpeta: "gacha", titulo: "Gacha", emoji: "🎴", descripcion: "Tira, reclama y presume de colección." },
  { carpeta: "perfil", titulo: "Perfil", emoji: "🌟", descripcion: "Tu ficha, tu nivel y tu gente." },
  { carpeta: "descargas", titulo: "Descargas", emoji: "📥", descripcion: "Música, vídeos y archivos de varias fuentes." },
  { carpeta: "stickers", titulo: "Stickers", emoji: "🖌️", descripcion: "Crea stickers y paquetes." },
  { carpeta: "ia", titulo: "IA", emoji: "🧠", descripcion: "Texto, voz, imagen y música." },
  { carpeta: "fun", titulo: "Diversión", emoji: "🎉", descripcion: "Juegos y tonterías para el grupo." },
  { carpeta: "utils", titulo: "Utilidades", emoji: "🔔", descripcion: "Lo del día a día: clima, QR, recordatorios." },
  { carpeta: "info", titulo: "Info", emoji: "ℹ️", descripcion: "El bot contándose a sí mismo." },
  { carpeta: "admin", titulo: "Admin", emoji: "🛡️", descripcion: "Herramientas para administrar el grupo." },
  { carpeta: "subbots", titulo: "Sub-bots", emoji: "🤖", descripcion: "Tu propio bot colgado de este." },
  { carpeta: "owner", titulo: "Owner", emoji: "👑", descripcion: "Solo para los dueños del bot." },
  { carpeta: "premium", titulo: "Premium", emoji: "💎", descripcion: "Lo que trae el plan premium." },
  { carpeta: "test", titulo: "Test", emoji: "🧪", descripcion: "Pruebas internas del bot." },
];

export function tituloDe(carpeta) {
  const hallada = CATEGORIAS.find((c) => c.carpeta === carpeta);
  if (hallada) return hallada;
  const nombre = String(carpeta || "").replace(/^./, (l) => l.toUpperCase());
  return { carpeta, titulo: nombre, emoji: "📁", descripcion: "" };
}

export function catalogo(comandos, ocultos = new Set()) {
  if (!comandos || !comandos.size) return [];
  const porCarpeta = new Map();
  for (const [nombre, plugin] of comandos) {
    if (!plugin || ocultos.has(nombre)) continue;
    const carpeta = plugin.carpeta || "otros";
    if (!porCarpeta.has(carpeta)) porCarpeta.set(carpeta, new Map());
    porCarpeta.get(carpeta).set(plugin, nombre);
  }
  const salida = [];
  for (const [carpeta, plugins] of porCarpeta) {
    const comandos_ = [];
    for (const [plugin, cualquiera] of plugins) {
      const nombres = Array.isArray(plugin.command) ? plugin.command : [plugin.command];
      const principal = nombres[0] || cualquiera;
      comandos_.push({ nombre: String(principal).toLowerCase(), otro: cualquiera !== principal ? String(cualquiera).toLowerCase() : null, alias: nombres.slice(1).map((n) => String(n).toLowerCase()), plugin });
    }
    comandos_.sort((a, b) => a.nombre.localeCompare(b.nombre));
    const vistos = new Set();
    const unicos = comandos_.filter((c) => { if (vistos.has(c.nombre)) return false; vistos.add(c.nombre); return true; });
    salida.push({ carpeta, comandos: unicos });
  }
  const orden = new Map(CATEGORIAS.map((c, i) => [c.carpeta, i]));
  salida.sort((a, b) => (orden.get(a.carpeta) ?? 99) - (orden.get(b.carpeta) ?? 99) || a.carpeta.localeCompare(b.carpeta));
  const usados = new Set();
  const vistas = [];
  for (const bloque of salida) {
    const conLista = CATEGORIAS.filter((c) => c.carpeta === bloque.carpeta && c.solo);
    const general = CATEGORIAS.find((c) => c.carpeta === bloque.carpeta && !c.solo);
    for (const especifica of conLista) {
      const suyos = bloque.comandos.filter((c) => !usados.has(c.nombre) && (especifica.solo.includes(c.nombre) || c.alias.some((a) => especifica.solo.includes(a))));
      suyos.forEach((c) => usados.add(c.nombre));
      if (suyos.length) vistas.push({ ...tituloDe(bloque.carpeta), ...especifica, comandos: suyos });
    }
    const resto = bloque.comandos.filter((c) => !usados.has(c.nombre));
    resto.forEach((c) => usados.add(c.nombre));
    if (resto.length) vistas.push({ ...tituloDe(bloque.carpeta), ...(general || {}), comandos: resto });
  }
  return vistas;
}

export function buscarCategoria(catalogo_, pedido) {
  const busca = String(pedido || "").toLowerCase().trim();
  if (!busca) return null;
  return catalogo_.find((c) => c.carpeta === busca || c.titulo.toLowerCase() === busca || c.titulo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === busca.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) || null;
}
