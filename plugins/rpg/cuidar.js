/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { enviarConBotones, rapido, lista } from "../../lib/botones.js";

function checkLevelUp(pet) {
  let subio = false;
  while (pet.points >= pet.level * 100 && pet.level < 50) {
    pet.points -= pet.level * 100;
    pet.level++;
    subio = true;
  }
  return subio;
}

const CUIDADOS = {
  "banar": {
    "label": "Bañar",
    "verb": "bañaste",
    "points": 3,
    "cooldown": 720000
  },
  "cepillar": {
    "label": "Cepillar",
    "verb": "cepillaste",
    "points": 2,
    "cooldown": 360000
  },
  "limpiar": {
    "label": "Limpiar",
    "verb": "limpiaste su espacio",
    "points": 2,
    "cooldown": 600000
  },
  "beber": {
    "label": "Dar agua",
    "verb": "le diste agua a",
    "points": 1,
    "cooldown": 240000
  },
  "premiar": {
    "label": "Dar premio",
    "verb": "premiaste a",
    "points": 3,
    "cooldown": 900000
  },
  "dormir": {
    "label": "Poner a dormir",
    "verb": "ayudaste a dormir a",
    "points": 4,
    "cooldown": 1800000
  },
  "despertar": {
    "label": "Despertar",
    "verb": "despertaste a",
    "points": 2,
    "cooldown": 1800000
  },
  "curar": {
    "label": "Curar",
    "verb": "cuidaste y curaste a",
    "points": 5,
    "cooldown": 3600000
  },
  "revisar": {
    "label": "Revisar",
    "verb": "revisaste a",
    "points": 1,
    "cooldown": 300000
  },
  "correr": {
    "label": "Correr",
    "verb": "saliste a correr con",
    "points": 5,
    "cooldown": 1080000
  },
  "nadar": {
    "label": "Nadar",
    "verb": "nadastes con",
    "points": 5,
    "cooldown": 1200000
  },
  "buscar": {
    "label": "Juego de buscar",
    "verb": "jugaste a buscar con",
    "points": 4,
    "cooldown": 720000
  },
  "traer": {
    "label": "Jugar a traer",
    "verb": "jugaste a traer con",
    "points": 3,
    "cooldown": 600000
  },
  "esconder": {
    "label": "Escondidas",
    "verb": "jugaste a las escondidas con",
    "points": 2,
    "cooldown": 480000
  },
  "cantar": {
    "label": "Cantar",
    "verb": "cantaste para",
    "points": 2,
    "cooldown": 480000
  },
  "bailar": {
    "label": "Bailar",
    "verb": "bailaste con",
    "points": 2,
    "cooldown": 480000
  },
  "foto": {
    "label": "Hacer foto",
    "verb": "te hiciste una foto con",
    "points": 1,
    "cooldown": 300000
  },
  "proteger": {
    "label": "Proteger",
    "verb": "protegiste a",
    "points": 4,
    "cooldown": 900000
  },
  "mimar": {
    "label": "Mimar",
    "verb": "mimaste a",
    "points": 3,
    "cooldown": 600000
  },
  "cocinar": {
    "label": "Preparar comida",
    "verb": "preparaste comida para",
    "points": 4,
    "cooldown": 1200000
  }
};
const ACCIONES = {
  acariciar: { label: "Acariciar", verb: "acariciaste", points: 1, cooldown: 10 * 60 * 1000, field: "lastPet" },
  alimentar: { label: "Alimentar", verb: "alimentaste", points: 2, cooldown: 5 * 60 * 1000, field: "lastFeed" },
  pasear: { label: "Pasear", verb: "paseaste", points: 5, cooldown: 15 * 60 * 1000, field: "lastWalk" },
  jugar: { label: "Jugar", verb: "jugaste con", points: 3, cooldown: 8 * 60 * 1000, field: "lastPlay" },
  entrenar: { label: "Entrenar", verb: "entrenaste a", points: 7, cooldown: 20 * 60 * 1000, field: "lastTrain" },
  descansar: { label: "Descansar", verb: "dejaste descansar a", points: 2, cooldown: 30 * 60 * 1000, field: "lastRest" },
  ...Object.fromEntries(Object.entries(CUIDADOS).map(([key, value]) => [key, { ...value, field: `last_${key}` }])),
};

export default {
  command: ["acariciar", "alimentar", "pasear", "nombrar", "jugar", "entrenar", "descansar", ...Object.keys(CUIDADOS)],
  execute: async (ctx) => {
    const { sender, comando, args, enviartexto, db } = ctx;
    if (!db.users[sender] || !db.users[sender].pets) return enviartexto("❌ No tienes mascotas. Adopta una primero.");

    const user = db.users[sender];
    const target = args[0]?.toLowerCase();
    if (!target) return enviartexto("🐾 Menciona el animal o su nombre.");

    let petKey = null;
    for (const [key, p] of Object.entries(user.pets)) {
      if (key.toLowerCase() === target || String(p.name || key).toLowerCase() === target) {
        petKey = key;
        break;
      }
    }
    if (!petKey) return enviartexto("❌ No tienes esa mascota.");

    const pet = user.pets[petKey];
    const now = Date.now();
    if (comando === "nombrar") {
      const cd = 24 * 60 * 60 * 1000;
      if (now - (pet.lastRename || 0) < cd) return enviartexto("⏳ Solo puedes cambiar el nombre 1 vez cada 24 horas.");
      const newName = args.slice(1).join(" ");
      if (!newName) return enviartexto("⚠️ Escribe el nuevo nombre.");
      pet.name = newName.slice(0, 20);
      pet.lastRename = now;
      return enviartexto(`✅ El animal ahora se llama *${pet.name}*.`);
    }

    const accion = ACCIONES[comando];
    if (!accion) return enviartexto("❌ Ese cuidado no existe.");
    const ultimo = Number(pet[accion.field] || 0);
    if (now - ultimo < accion.cooldown) {
      const minutos = Math.max(1, Math.ceil((accion.cooldown - (now - ultimo)) / 60000));
      return enviartexto(`⏳ ${pet.name} necesita un descanso. Prueba de nuevo en ${minutos} min.`);
    }
    pet[accion.field] = now;
    pet.points = Number(pet.points || 0) + accion.points;
    pet.level = Math.max(1, Number(pet.level || 1));
    const subio = checkLevelUp(pet);

    const texto = [
      "┏━━━〔 🐾 𝐂𝐔𝐈𝐃𝐀𝐃𝐎 〕━━━┓",
      `┃ ✨ ${accion.verb} *${pet.name || petKey}*.`,
      `┃ ➤ *+${accion.points}* puntos`,
      "┃",
      `┃ 📈 *Nivel:* ${pet.level}`,
      `┃ ✨ *Puntos:* ${pet.points}/${pet.level * 100}`,
      "┗━━━━━━━━━━━━━━━━━━━━━━━━┛",
      subio ? `🎉 *¡${pet.name || petKey} ha subido al nivel ${pet.level}!* 🚀` : "",
      "🐾 ¡Sigue cuidándola! Toca un botón o abre «Más cuidados».",
    ].filter(Boolean).join("\n");

    const prefijo = String(ctx.PREFIX || ctx.config?.prefix?.[0] || ".");
    const botonesRapidos = ["alimentar", "jugar", "pasear"].map((key) =>
      rapido(ACCIONES[key].label, `${prefijo}${key} ${petKey}`)
    );
    const filasDe = (keys) => keys.map((key) => ({
      id: `${prefijo}${key} ${petKey}`,
      title: ACCIONES[key].label,
      description: `+${ACCIONES[key].points} puntos · cuidado de mascota`,
    }));
    const botones = [
      ...botonesRapidos,
      lista("🧼 Higiene y salud", [{ title: "Cuidados básicos", rows: filasDe(["banar", "cepillar", "limpiar", "beber", "curar", "revisar"]) }]),
      lista("🎾 Actividades", [{ title: "Ejercicio y juegos", rows: filasDe(["correr", "nadar", "buscar", "traer", "esconder", "cantar", "bailar", "foto"]) }]),
      lista("💖 Mimos y rutina", [{ title: "Cuidados especiales", rows: filasDe(["premiar", "dormir", "despertar", "proteger", "mimar", "cocinar"]) }]),
    ];

    if (ctx.sock?.sendMessage && ctx.from) {
      await enviarConBotones(ctx.sock, ctx.from, { texto, titulo: "Mascotas de Ado", pie: "Ado-Bot · Sistema de mascotas", botones, cita: ctx.m });
    } else {
      await enviartexto(`${texto}\n\nUsa los botones de cuidado o los comandos de mascotas del menú.`);
    }
  }
};