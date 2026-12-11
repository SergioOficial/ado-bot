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
  if (/^\d{8,15}@s\.whatsapp\.net$/.test(value)) return value;
  return null;
};

export default {
  command: ["staff", "addstaff", "staffadd", "delstaff", "removestaff", "staffdel"],
  category: "owner",
  description: "Lista y administra los permisos Staff.",
  isOwner: true,

  execute: async (ctx) => {
    const { comando, args = [], m, db, enviartexto, getTargetFromMsg, jidToNumber, PREFIX } = ctx;
    db.users ||= {};

    if (["staff", "stafflist"].includes(comando)) {
      const miembros = Object.entries(db.users)
        .filter(([, user]) => user?.staff === true)
        .map(([jid]) => jid);
      if (!miembros.length) return enviartexto("🛡️ *Staff de Ado-Bot*\n\nTodavía no hay miembros Staff.");
      const lista = miembros.map((jid, i) => {
        const numero = typeof jidToNumber === "function" ? jidToNumber(jid) : jid.split("@")[0];
        return `${i + 1}. @${numero}`;
      });
      return enviartexto("🛡️ *Staff de Ado-Bot*\n\n" + lista.join("\n") +
        `\n\nTotal: ${miembros.length}`);
    }

    const quitar = ["delstaff", "removestaff", "staffdel"].includes(comando);
    let objetivo = typeof getTargetFromMsg === "function" ? getTargetFromMsg(m, args) : null;
    let jid = normalizarJid(objetivo?.jid || objetivo);
    if (!jid) {
      const numero = String(args.find((a) => /^\+?\d{8,15}$/.test(String(a))) || "").replace(/\D/g, "");
      if (numero) jid = `${numero}@s.whatsapp.net`;
    }

    if (!jid) {
      return enviartexto(
        `⚠️ Menciona a la persona, responde a su mensaje o escribe su número.\n` +
        `> Dar permiso: *${PREFIX}addstaff @usuario*\n` +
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
      `🛡️ *Permiso Staff concedido*\n> Usuario: +${numero}\n\n` +
      "Ya puede usar los comandos marcados como Staff. No recibe permisos de Owner."
    );
  },
};
