/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 *
 * La cacería sirve exclusivamente para conseguir mascotas.
 * No entrega XP, puntos ni monedas.
 */
export default {
  command: ["cazar", "hunt"],
  execute: async (ctx) => {
    const { sender, enviartexto, db, config } = ctx;
    if (!db.users[sender]) db.users[sender] = {};
    const user = db.users[sender];

    const now = Date.now();
    const cd = 5 * 60 * 1000;
    if (now - (user.lastCazar || 0) < cd) {
      const remain = cd - (now - user.lastCazar);
      return enviartexto(
        `⏳ Estás recuperando energía. Vuelve en *${Math.floor(remain / 60000)}m ${Math.floor((remain % 60000) / 1000)}s*.`,
      );
    }

    user.lastCazar = now;

    // Probabilidades de encontrar cada especie.
    const roll = Math.floor(Math.random() * 100) + 1;
    let animal = null;

    if (roll === 1) animal = "godzilla";
    else if (roll <= 3) animal = "megalodon";
    else if (roll <= 8) animal = "leon";
    else if (roll <= 14) animal = "alce";
    else if (roll <= 24) animal = "ñandu";
    else if (roll <= 44) animal = "jabali";
    else if (roll <= 77) animal = "conejo";
    else if (roll <= 90) animal = "cucaracha";

    if (!animal) {
      return enviartexto(
        "🌲 *Cacería fallida*\n\nPasaste un rato explorando el bosque, pero no encontraste ninguna mascota.",
      );
    }

    // 70 % de atraparlo y 30 % de que escape.
    const atrapado = Math.random() < 0.7;
    if (!atrapado) {
      return enviartexto(
        `🦊 *¡El/La ${animal} se escapó!*\n\nNo conseguiste atraparlo. Prueba de nuevo más tarde.`,
      );
    }

    if (!user.pets) user.pets = {};

    if (user.pets[animal]) {
      const pet = user.pets[animal];
      return enviartexto(
        `🏹 *¡Encontraste otro/a ${animal}!*

Pero *${pet.name || animal}* ya forma parte de tu equipo. No recibiste puntos ni experiencia: la cacería solo consigue mascotas nuevas.`,
      );
    }

    const nombre = animal.charAt(0).toUpperCase() + animal.slice(1);
    user.pets[animal] = {
      name: nombre,
      level: 1,
      points: 0,
      lastPet: 0,
      lastFeed: 0,
      lastWalk: 0,
      lastRename: 0,
    };

    return enviartexto(
      `┏━━━〔 🏹 𝐂𝐀𝐂𝐄𝐑𝐈́𝐀 〕━━━┓
┃ 🐾 *¡Has conseguido una mascota nueva!*
┃
┃ 🎉 *${nombre}* se ha unido a tu equipo.
┃ ⭐ Nivel inicial: *1*
┃
┃ Usa *${config.prefix?.[0] || "."}animal* para ver tus mascotas.
┗━━━━━━━━━━━━━━━━━━━━━━━━┛
`.trim(),
    );
  },
};
