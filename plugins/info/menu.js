/**
 * riokuroxi — https://github.com/riokuroxi-svg
 * Copyright (C) 2026 riokuroxi-svg
 * SPDX-License-Identifier: AGPL-3.0-only
 * Mantener esta cabecera es obligatorio por AGPL. Ver NOTICE.
 * Parte portada de Shin-MD (https://github.com/riokuroxi-svg/Shin-MD)
 *
 * plugins/info/menu.js — el menú, en una sola burbuja.
 *
 * QUÉ CAMBIÓ
 * ----------
 * Antes mandaba la imagen y, detrás, un segundo mensaje con la lista desplegable
 * de categorías («Selecciona una categoría»): dos mensajes por cada `.menu`, y el
 * segundo tapaba al primero. Luego fue una tarjeta de texto con la portada de
 * fondo, sin botones: las categorías había que escribirlas a mano.
 *
 * Ahora sale **una sola burbuja** con la portada, la etiqueta de la oferta
 * («¡Buenas Noches! 🌙», con el canal), el texto del menú y un botón
 * *☰ Ver categorías* que abre la hoja de categorías dentro del mismo mensaje.
 * Al elegir una se abre su hoja de comandos, igual que escribiendo
 * `.menu <categoría>`.
 *
 * La hoja nativa admite diez filas, así que las categorías van de ocho en ocho:
 * la novena fila es *Página siguiente* y la última, *.allmenu* (la lista entera).
 *
 * AVISO HONESTO: el desplegable `single_select` no se pinta en iPhone ni en
 * WhatsApp para Mac, y en WhatsApp Web pide abrir el teléfono. En Android se ve
 * bien. Con los botones apagados (`BOTONES=off`) o si el teléfono se niega, cae
 * al texto con las categorías escritas, que llega igual.
 *
 * Los comandos NO están escritos a mano aquí: se leen de los plugins que de
 * verdad están cargados (`pluginLoader`). Si un comando se añade, aparece solo; si
 * se borra, desaparece. Así el menú no vuelve a quedarse atrás.
 */
import { LEYENDA, CREDITO, marcar, catalogo, buscarCategoria, CATEGORIAS } from "../../lib/menu-ayuda.js";
import { descripcionDe } from "../../lib/descripciones.js";
import { canalDelBot, enlaceDelBot } from "../../lib/ajustes.js";
import { commands } from "../../pluginLoader.js";
import { enviarConBotones, lista } from "../../lib/botones.js";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

/** Nombres del propio menú: no se enseñan como si fueran comandos. */
const OCULTOS = new Set(["menu", "help", "menú", "ayuda", "allmenu", "comandos", "menucat", "categorias", "categorías"]);

/** Corte entre bloques. */
const HILO = "⋆｡ﾟ☁︎｡°࿐";

/** `» ˚୨•(=^●ω●^=)• ⊹ `Categoría` ⊹` */
const cabecera = (emoji, titulo) => `» ˚୨•(=^●ω●^=)• ⊹ ${emoji} \`${titulo}\` ⊹`;

/** Un comando con sus alias: `✧ `.work` `.w`` */
const enLinea = (p, c, completos = false) =>
  `\`${p}${c.nombre}\`` + (c.alias.length ? " " + (completos ? c.alias : c.alias.slice(0, 8)).map((a) => `\`${p}${a}\``).join(" ") : "");

export default {
  command: ["menu", "help", "menú", "ayuda"],
  execute: async (ctx) => {
    const { sock, sender, from, m, enviartexto, BOT_NAME, config, PREFIX, db, args } = ctx;
    const numero = sender.split("@")[0];
    const pedido = args.join(" ").trim();
    const p = PREFIX || ".";

    // ═══════════ DATOS DEL BOT ═══════════
    let version = "1.2.0";
    try {
      const pkg = JSON.parse(fs.readFileSync(path.resolve("./package.json"), "utf8"));
      version = pkg.version || version;
    } catch {
      /* sin package.json se queda la versión de arriba */
    }

    const uptime = process.uptime();
    const dias = Math.floor(uptime / 86400);
    const horas = Math.floor((uptime % 86400) / 3600);
    const mins = Math.floor((uptime % 3600) / 60);
    let tiempoStr = "";
    if (dias > 0) tiempoStr += `${dias}d `;
    if (horas > 0) tiempoStr += `${horas}h `;
    tiempoStr += `${mins}m`;

    const plataforma = `${os.type()} ${os.release()} ${os.arch()}`;
    const totalUsers = Object.keys(db.users || {}).length.toLocaleString("en-US");

    const miJid = sock.user?.id || "";
    const miNumero = miJid.split("@")[0].split(":")[0];
    const esPrincipal = (config.owners || []).some((o) => (o.number || o) === miNumero);
    const botDb = db.users[`${miNumero}@s.whatsapp.net`] || {};
    const esPremium = botDb.premium === true;
    const tipoBot = esPrincipal ? "Owner" : esPremium ? "Prem-bot" : "Sub-Bot";

    const meses = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sep.", "oct.", "nov.", "dic."];
    const ahora = new Date();
    const fecha = `${ahora.getDate()} ${meses[ahora.getMonth()]} ${ahora.getFullYear()}, ${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")} ${ahora.getHours() >= 12 ? "PM" : "AM"}`;

    // El canal y el enlace se pueden cambiar con `.setchannel` y `.setlink`; si
    // no se ha tocado nada, se usan los de siempre.
    const CANAL_ENLACE = "https://whatsapp.com/channel/0029Vb758GP6rsQkqWy5Xm2j";
    const canalPropio = canalDelBot(db);
    const CANAL_JID = "120363426775955206@newsletter";
    const CANAL_NOMBRE = canalPropio?.nombre || "⍪❖Ƭʜᴇ 𝑺𝒆𝒓𝒈𝒊𝒐—͟͟͞͞ꫂ •≏ 𝐎𝐟𝐢𝐜𝐢𝐚𝐥 𝐜𝐡𝐚𝐧𝐧𝐞𝐥⎚";
    const enlace = enlaceDelBot(db, config);
    const pfp = "https://i.postimg.cc/tCxLWwN2/1795823999862.jpg";

    let grupos = catalogo(commands, OCULTOS);

    // Si el mapa de plugins está vacío (el cargador aún no ha corrido, o alguien
    // llamó al menú desde una prueba), no se puede listar comandos. Antes de
    // mandar un error se enseña al menos el mapa de categorías, que es fijo.
    if (!grupos.length) {
      grupos = CATEGORIAS.map((c) => ({ ...c, comandos: [] }));
    }
    const totalComandos = grupos.reduce((n, g) => n + g.comandos.length, 0);
    const sinPlugins = totalComandos === 0;

    const cabeceraBot = `> *¡ʜᴏʟᴀ!* @${numero}, mucho gusto. Soy *${BOT_NAME || "Ado-Bot"}* (⁠ ⁠ꈍ⁠ᴗ⁠ꈍ⁠)\n` +
      `⌒࣪᷼⏜͡ ۪ ࿚ꨪᰰ࿙ ࣭࣪⢏࣭۟⢢࣭ׄ᎐፝֟᎐࣭ׄ⡔࣭۟⡹࣭ׄ ࿚ꨪᰰ࿙ ۪ ͡⏜ׄ᷼⌒\n\n` +
      `: ̗̀│ꕥ *ᴛɪᴘᴏ ::* ${tipoBot}\n` +
      `│❀ *ᴠᴇʀsɪóɴ ::* ${version}\n` +
      `│☄︎ *sɪsᴛᴇᴍᴀ ::* ${plataforma}\n` +
      `│❖ *ᴜsᴇʀs ::* ${totalUsers}\n` +
      `│❖ *ᴇɴᴄᴇɴᴅɪᴅᴏ ::* ${tiempoStr}\n` +
      `│❖ *ᴀʜᴏʀᴀ ::* ${fecha}\n` +
      `│❖ *ᴘʀᴇғɪᴊᴏ ::* ${p} · *ᴄᴏᴍᴀɴᴅᴏs ::* ${totalComandos}\n\n` +
      `⌒࣪᷼⏜͡ ۪ ࿚ꨪᰰ࿙ ࣭࣪⢏࣭۟⢢࣭ׄ᎐፝֟᎐࣭ׄ⡔࣭۟⡹࣭ׄ ࿚ꨪᰰ࿙ ۪ ͡⏜ׄ᷼⌒\n\n` +
      `⋆｡ﾟ🎄 ｡° *ᴄᴏᴍ꯭ᴀ꯭ɴ꯭ᴅ꯭ᴏ꯭s* ﾟ｡˚₊ 𓂃`;

    let texto;
    /** Si el menú principal va en una sola burbuja con botón, se arma aquí. */
    let tarjeta = null;

    // ═══════════ UNA CATEGORÍA ═══════════
    // `.menu pagina 2` pasa de hoja en el menú de una pieza.
    const paginaPedida = /^pagina\s+(\d+)$/.exec(pedido.toLowerCase());

    const categoria = pedido && !paginaPedida && pedido !== "all" && pedido !== "todo" ? buscarCategoria(grupos, pedido) : null;

    if (categoria) {
      const lineas = [cabeceraBot, "", cabecera(categoria.emoji, categoria.titulo)];
      if (categoria.descripcion) lineas.push(`> ✐ ${categoria.descripcion}`);
      lineas.push("");
      for (const c of categoria.comandos) {
        const desc = descripcionDe(c.nombre) || descripcionDe(c.alias[0]);
        const marcas = Boolean(c.plugin.isOwner);
        lineas.push(`✧ ${enLinea(p, c, categoria.carpeta === "pokemon")}${marcas ? " Ⓓ" : ""}`);
        if (desc) lineas.push(`> ${desc}`);
        lineas.push("");
      }
      lineas.push(`${HILO}\n> Volver: *${p}menu*\n> Otra: *${p}menu <categoría>*`);
      texto = lineas.join("\n");
    } else if (pedido && !paginaPedida && !(pedido === "all" || pedido === "todo")) {
      // No es una categoría: se le dan los nombres posibles, sin regañar.
      return enviartexto(
        `❌ No hay ninguna categoría *${pedido}*.\n\n` +
          grupos.map((g) => `│ ${g.emoji} *${g.titulo}* — \`${p}menu ${g.carpeta}\``).join("\n") +
          `\n\n> Ejemplo: *${p}menu admin*`
      );
    } else {
      // ═══════════ MENÚ PRINCIPAL · UNA SOLA BURBUJA CON DOBLE HOJA ═══════════
      // Todas las categorías van DENTRO de la tarjeta: WhatsApp enseña una en
      // el hilo y el resto en la hoja que sube desde abajo (`bottom_sheet`).
      // Cada categoría es a su vez un `single_select`, así que al tocarla se
      // abre su SEGUNDA hoja nativa con los comandos listos para pulsar, sin
      // mandar otro mensaje.
      //
      // Lo que se quedó viejo en el menú de antes no fue la hoja: era la
      // mezcla. Cuando el mismo mensaje lleva un enlace, una respuesta rápida
      // y selectores, WhatsApp Web lo descarta entero. Aquí van SOLO selectores
      // y los extras en su propia hoja.
      //
      // La hoja nativa admite diez filas por sección: la categoría entera
      // se manda en tramos de nueve filas, cada tramo su propia sección,
      // sin filas de desborde.
      const hora = new Date().getHours();
      const saludo = hora < 12 ? "¡Buenos Días! ☀️" : hora < 19 ? "¡Buenas Tardes! 🌤️" : "¡Buenas Noches! 🌙";

      // Dos categorías pueden compartir carpeta (RPG y Mascotas viven en `rpg`).
      // La segunda se pide por su título para no repetir el destino.
      const usadas = new Set();
      const botonesHoja = grupos.map((g) => {
        const destino = !usadas.has(g.carpeta) ? g.carpeta : g.titulo.toLowerCase();
        usadas.add(g.carpeta);
        const filaDe = (c) => ({
          title: `${p}${c.nombre}`,
          description: descripcionDe(c.nombre) || descripcionDe(c.alias?.[0]) || "",
          id: `${p}${c.nombre}`,
        });
        // Sin plugins cargados no hay comandos que enseñar, pero la categoría
        // sigue estando: se deja la sección que la abre entera.
        const secciones = [];
        if (!g.comandos.length) {
          secciones.push({
            title: `${g.emoji} ${g.titulo}`,
            rows: [{ title: `${g.emoji} ${g.titulo}`, description: `escribe ${p}menu ${destino}`, id: `${p}menu ${destino}` }],
          });
        } else {
          for (let ini = 0; ini < g.comandos.length; ini += 9) {
            const tramo = g.comandos.slice(ini, ini + 9);
            secciones.push({
              title: `${g.emoji} ${g.titulo} (${ini + tramo.length}/${g.comandos.length})`,
              rows: tramo.map(filaDe),
            });
          }
        }
        return lista(`${g.emoji} ${g.titulo}`, secciones);
      });

      // Los extras, en su propia hoja: ni un enlace ni una respuesta rápida
      // suelta en la tarjeta.
      botonesHoja.push(
        lista("📌 Más opciones", [
          {
            title: "Más opciones",
            rows: [
              { title: "📜 Todos los comandos", description: "la lista entera", id: `${p}allmenu` },
              { title: "👤 Mi perfil", description: "tu ficha", id: `${p}perfil` },
              { title: "🏓 Ping", description: "ver si responde", id: `${p}ping` },
            ],
          },
        ]),
      );

      const lineas = [cabeceraBot, ""];
      lineas.push(`⋆｡ﾟ📖 ｡° *ɢᴜíᴀ ʀᴀᴘɪᴅᴀ* ﾟ｡˚₊ 𓂃`);
      lineas.push(`> ✧ Toca *☰ Ver categorías* y elige una: se abre su hoja con los comandos.`);
      lineas.push(`> ✧ O escríbelo: \`${p}menu <categoría>\` · \`${p}allmenu\` · \`${p}menu all\``);
      lineas.push("");
      if (sinPlugins) {
        lineas.push("> ⚠️ Los plugins aún no están cargados: se ven las categorías, no los comandos.");
        lineas.push("");
      }
      lineas.push(`${HILO}`);
      lineas.push(`🔗 ${enlace}`);
      lineas.push("");
      lineas.push(LEYENDA);
      lineas.push("");
      // Corrección de Roxi: no atribuir al bot un canal ajeno a Ado.
      // Si el dueño configuró otro canal, solo se usa su metadata de newsletter:
      // un JID numérico no permite reconstruir un enlace público de invitación.
      if (!canalPropio) lineas.push(`📢 Canal: ${CANAL_ENLACE}`);
      lineas.push(CREDITO);
      texto = lineas.join("\n");

      tarjeta = {
        botones: botonesHoja,
        // La cinta lleva al canal del bot: la del enlace del repo no dice nada.
        oferta: { text: saludo, url: canalPropio?.enlace || CANAL_ENLACE },
        // Una entrada en el hilo, el resto al desplegar la hoja.
        hoja: {
          titulo: "Por favor selecciona el menú",
          boton: "☰ Ver categorías",
          visibles: 1,
          divisiones: botonesHoja.map((_, i) => i),
        },
      };
    }

    texto = marcar(texto.trim(), p, commands);

    const textoConCreditosAviso =
      texto +
      `\n\n*ᴍᴀᴅᴇ ʙʏ ᴛʜᴇ sᴇʀɢɪᴏ ᴅᴇᴠ*\n*ᴛʜᴇsᴇʀɢɪᴏ_ʏᴛ* · *ᴛʜᴇsᴇʀɢɪᴏʏᴛ_2214*`;

    // ── Camino nuevo: una sola burbuja con portada y hoja de categorías ──
    // `enviarConBotones` se cae sola al texto con las opciones escritas si el
    // teléfono no acepta la tarjeta; aquí solo queda avisar en consola.
    if (tarjeta) {
      const armado = await enviarConBotones(sock, from, {
        texto: textoConCreditosAviso,
        pie: "",
        imagen: pfp,
        botones: tarjeta.botones,
        oferta: tarjeta.oferta,
        hoja: tarjeta.hoja,
        cita: m,
      });
      return armado;
    }

    try {
      // WhatsApp/Baileys espera la miniatura como Buffer para renderizar
      // correctamente la tarjeta; thumbnailUrl por sí solo puede mostrarse negro.
      const imageResponse = await fetch(pfp, { signal: AbortSignal.timeout(12000) });
      if (!imageResponse.ok) throw new Error(`No se pudo descargar el banner: HTTP ${imageResponse.status}`);
      const thumbnail = Buffer.from(await imageResponse.arrayBuffer());

      const textoConCreditos = texto +
        `\n\n*ᴍᴀᴅᴇ ʙʏ ᴛʜᴇ sᴇʀɢɪᴏ ᴅᴇᴠ*\n*ᴛʜᴇsᴇʀɢɪᴏ_ʏᴛ* · *ᴛʜᴇsᴇʀɢɪᴏʏᴛ_2214*`;

      await sock.sendMessage(
        from,
        {
          text: textoConCreditos,
          mentions: [sender],
          contextInfo: {
            forwardingScore: 1,
            isForwarded: true,
            externalAdReply: {
              title: BOT_NAME || "Ado-Bot",
              body: "Made by The Sergio Dev",
              sourceUrl: "https://ado.bot-keep.xyz",
              thumbnail,
              mediaType: 1,
              previewType: 0,
              renderLargerThumbnail: true,
              showAdAttribution: false,
            },
            forwardedNewsletterMessageInfo: {
              newsletterJid: CANAL_JID,
              newsletterName: CANAL_NOMBRE,
              serverMessageId: 1,
            },
          },
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("⚠️ No se pudo enviar el menú con imagen:", err?.stack || err);
      await enviartexto(texto);
    }
  },
};
