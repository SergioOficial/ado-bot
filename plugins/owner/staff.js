/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Gestión de permisos Staff de Ado-Bot.
 *
 * .staff                 lista el staff
 * .addstaff @usuario     concede acceso Staff
 * .delstaff @usuario     retira acceso Staff
 *
 * Solo los Owners pueden administrar el Staff. Los permisos se guardan en
 * db.users y sobreviven reinicios. Staff no obtiene permisos de Owner.
 */

const normalizarJid = (jid) => {
  const value = String(jid || "").trim();
  if (/^\\d{8,15}@s\\.whatsapp\\.net$/i.test(value)) return value;
  return null;
};

/**
 * WhatsApp puede entregar las menciones como @lid. El router identifica al
 * autor por su número, así que antes de guardar el permiso convertimos ese LID
 * a PN usando el mapa de Baileys o los participantes del grupo.
 */
export async function resolverJidStaff(jid, sock, chat) {
  const directo = normalizarJid(jid);
  if (directo) return directo;
  if (!/^\\d{8,20}@lid$/i.test(String(jid || ""))) return null;

  try {
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(jid);
    const resuelto = normalizarJid(typeof pn === "string" ? pn : pn?.jid || pn?.phoneNumber);
    if (resuelto) return resuelto;
  } catch {}

  try {
    if (chat && String(chat).endsWith("@g.us")) {
      const meta = await sock?.groupMetadata?.(chat);
      const participante = meta?.participants?.find((p) =>
        [p?.id, p?.lid, p?.jid].some((id) => String(id || "").toLowerCase() === String(jid).toLowerCase())
      );
      if (participante) {
        for (const candidato of [participante.phoneNumber, participante.pn, participante.jid, participante.id]) {
          const resuelto = normalizarJid(candidato);
          if (resuelto) return resuelto;
        }
      }
    }
  } catch {}

  return null;
}

export default {
  command: ["staff", "addstaff", "staffadd", "delstaff", "removestaff", "staffdel"],
  category: "owner",
  description: "Lista y administra los permisos Staff.",
  isOwner: true,

  execute: async (ctx) => {
    const { comando, args = [], m, db, sock, from, enviartexto, getTargetFromMsg, jidToNumber, PREFIX } = ctx;
    db.users ||= {};

    if (["staff", "stafflist"].includes(comando)) {
      const miembros = Object.entries(db.users)
        .filter(([, user]) => user?.staff === true)
        .map(([jid]) => jid);
      if (!miembros.length) return enviartexto("🛡️ *Staff de Ado-Bot*\\n\\nTodavía no hay miembros Staff.");
      const lista = miembros.map((jid, i) => {
        const numero = typeof jidToNumber === "function" ? jidToNumber(jid) : jid.split("@")[0];
        return `${i + 1}. @${numero}`;
      });
      return enviartexto("🛡️ *Staff de Ado-Bot*\\n\\n" + lista.join("\\n") +
        `\\n\\nTotal: ${miembros.length}`);
    }

    const quitar = ["delstaff", "removestaff", "staffdel"].includes(comando);
    const objetivo = typeof getTargetFromMsg === "function" ? getTargetFromMsg(m, args) : null;
    let jid = await resolverJidStaff(objetivo?.jid || objetivo, sock, from);
    if (!jid) {
      const numero = String(args.find((a) => /^\\+?[\\d@.() -]{8,24}$/.test(String(a))) || "").replace(/\\D/g, "");
      if (numero.length >= 8 && numero.length <= 15) jid = `${numero}@s.whatsapp.net`;
    }

    if (!jid) {
      return enviartexto(
        `⚠️ No pude identificar a esa persona. Menciónala desde el grupo, responde a su mensaje o escribe su número completo.\\n` +
        `> Dar permiso: *${PREFIX}addstaff @usuario*\\n` +
        `> Quitar permiso: *${PREFIX}delstaff @usuario*`
      );
    }

    const numero = typeof jidToNumber === "function" ? jidToNumber(jid) : jid.split("@")[0];
    db.users[jid] ||= {};
    if (quitar) {
      if (db.users[jid].staff !== true) return enviartexto(`ℹ️ +${numero} no tiene permiso Staff.`);
      db.users[jid].staff = false;
      return enviartexto(`✅ Se retiró el permiso Staff a +${numero}. Sus demás datos se conservaron.`);
    }

    if (db.users[jid].staff === true) return enviartexto(`ℹ️ +${numero} ya pertenece al Staff.`);
    db.users[jid].staff = true;
    return enviartexto(
      `🛡️ *Permiso Staff concedido*\\n> Usuario: +${numero}\\n\\n` +
      "Ya puede usar los comandos marcados como Staff. No recibe permisos de Owner."
    );
  },
};
