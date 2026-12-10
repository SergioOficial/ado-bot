/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
export default {
  command: ["setbotbio", "setstatus"],
  isOwner: true,
  execute: async (ctx) => {
    const { sock, args, enviartexto } = ctx;
    const newBio = args.join(" ").trim();
    if (!newBio) return enviartexto("⚠️ Ingresa el texto.");
    try { await sock.updateProfileStatus(newBio); await enviartexto(`✅ *Biografía cambiada.*`); } catch { await enviartexto("❌ Error."); }
  }
};
