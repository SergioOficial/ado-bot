/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { resolverTelefonoPairing } from "../../lib/pairing-telefono.js";

export default {
  command: ["jadibot", "subbot", "code"],
  execute: async (ctx) => {
    const { sock, sender, from, args, enviartexto, jidToNumber, startSubbot, config, comando, db, isOwnerCheck } = ctx;

    // El código y cualquier número escrito se manejan solo en privado.
    if (comando === "code") {
      if (ctx.isGroup || String(from).endsWith("@g.us")) return enviartexto("🔒 Solicita el código por privado al bot.");
      const escrito = (args || []).join(" ").trim();
      const resultado = await resolverTelefonoPairing({ key: ctx.m?.key, sender, sock, escrito });
      if (!resultado.telefono) return enviartexto(`⚠️ No pude detectar tu teléfono. Usa ${config.prefix?.[0] || "."}code seguido de tu número completo con código de país.`);
      const destino = `${resultado.telefono}@s.whatsapp.net`;
      // Una entrada manual no demuestra que el remitente sea dueño del número.
      const creador = resultado.origen === "manual" ? null : resultado.telefono;
      return startSubbot(sock, destino, from, enviartexto, "code", creador, { noRegistrarDueno: resultado.origen === "manual" });
    }

    // 2. LÓGICA PARA EL PREM-BOT (.jadibot) - Solo Owners o Premium
    if (comando === "jadibot" || comando === "subbot") {
      if (ctx.isGroup || String(from).endsWith("@g.us")) return enviartexto("🔒 Solicita el código por privado al bot.");
      // Verificar rango
      const user = db.users[sender];
      const esOwner = isOwnerCheck(sender, sock);
      const esPremium = user && user.premium;

      if (!esOwner && !esPremium) {
        return enviartexto(
          `💎 *Acceso Denegado*\n\n` +
          `El comando *${config.prefix}jadibot <número>* es exclusivo para usuarios *Premium*.\n\n` +
          `Si tienes un código, canjéalo con: *${config.prefix}canjear <código>*\n` +
          `O usa *${config.prefix}code* para crear un sub-bot con tu propio número (Gratis).`
        );
      }

      // Si es premium/owner, validar el número
      const target = args[0]?.replace(/\D/g, "");
      if (!target || target.length < 8) {
        return enviartexto(`⚠️ Uso: ${config.prefix}jadibot <número con código de país>\nEjemplo: ${config.prefix}jadibot 5354386852`);
      }
      
      await startSubbot(sock, `${target}@s.whatsapp.net`, from, enviartexto, "code", jidToNumber(sender));
    }
  }
};
