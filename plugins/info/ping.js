/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
export default {
  command: ["ping", "p"],
  execute: async (ctx) => {
    const { sock, from, m } = ctx;
    const start = Date.now();
    const sent = await sock.sendMessage(from, { text: "`❏ ¡Pong!`\n> *𝙰𝚍𝚘𝑩𝒐𝒕*" }, { quoted: m });
    const latency = Date.now() - start;
    await sock.sendMessage(from, { text: ` *✰ ¡Pong!* \n> *Tiempo ⴵ*  ${latency} ms`, edit: sent.key });
  }
};
