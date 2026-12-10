/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { MASCOTAS_DISPONIBLES } from "../../lib/mascotas.js";

export default {
  command: ["adoptar", "adopt"],
  execute: async (ctx) => {
    const { sender, args, enviartexto, db, config } = ctx;

    if (!args[0]) return enviartexto(`🐾 Uso: ${config.prefix[0]}adoptar <mascota>\nEjemplo: ${config.prefix[0]}adoptar dragon\nConsulta todas con: ${config.prefix[0]}listamascotas`);

    const animal = args[0].toLowerCase();
    if (!MASCOTAS_DISPONIBLES.includes(animal)) {
      return enviartexto(`❌ *${args[0]}* no está disponible para adopción.\nUsa *${config.prefix[0]}listamascotas* para ver todas las especies.`);
    }

    if (!db.users[sender]) db.users[sender] = {};
    const user = db.users[sender];
    if (!user.pets) user.pets = {};

    const now = Date.now();
    const cooldown = 60 * 60 * 1000;
    if (now - (user.lastAdopt || 0) < cooldown) {
      const remain = cooldown - (now - user.lastAdopt);
      const min = Math.floor(remain / 60000);
      return enviartexto(`⏳ El refugio está cerrado. Vuelve en *${min} minutos* para adoptar otro animal.`);
    }

    if (user.pets[animal]) return enviartexto(`⚠️ Ya tienes un/a *${animal}* adoptado/a.`);

    user.pets[animal] = {
      name: animal.charAt(0).toUpperCase() + animal.slice(1),
      level: 1,
      points: 0,
      lastPet: 0,
      lastFeed: 0,
      lastWalk: 0,
      lastRename: 0
    };
    user.lastAdopt = now;

    await enviartexto(`
┏━━━〔 🐾 𝐀𝐃𝐎𝐏𝐂𝐈𝐎́𝐍 〕━━━┓
┃ ✨ ¡Has adoptado un/a *${animal}*!
┃
┃ 🏷️ *Nombre actual:* ${user.pets[animal].name}
┃ 📈 *Nivel:* 1
┃ ✨ *Puntos:* 0/100
┗━━━━━━━━━━━━━━━━━━━━━━━━┛
> Usa *${config.prefix[0]}nombrar ${animal} <nombre>* para ponerle un nombre.
`.trim());
  }
};