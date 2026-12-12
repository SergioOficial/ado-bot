/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Reacciones anime con GIF.
 *
 * Un solo archivo registra los 43 comandos para que todos aparezcan en el
 * menú de la categoría "reacciones". El GIF sale de un respaldo multi-fuente
 * (nekos.best → otakugifs → nekos.life) y se convierte a MP4 para que
 * WhatsApp lo reproduzca como GIF.
 */

import { obtenerReaccion } from "../../lib/reacciones-media.js";
import { numeroDe } from "../../lib/grupo.js";

const REACCIONES = {
  hug: ["🤗", "le dio un abrazo a"],
  kiss: ["😘", "le dio un beso a"],
  kill: ["🔪", "asesinó a"],
  pat: ["🫶", "le dio una caricia a"],
  slap: ["👋", "le dio una bofetada a"],
  punch: ["👊", "le dio un puñetazo a"],
  patear: ["🦵", "le dio una patada a"],
  poke: ["👉", "le dio un toque a"],
  tickle: ["🪶", "le hizo cosquillas a"],
  cuddle: ["🛏️", "se acurrucó con"],
  bite: ["🦷", "mordió a"],
  feed: ["🍚", "le dio de comer a"],
  nom: ["😋", "está comiendo con"],
  smile: ["😊", "le sonrió a"],
  wink: ["😉", "le guiñó el ojo a"],
  blush: ["😳", "se sonrojó por"],
  smug: ["😏", "se presume frente a"],
  happy: ["😄", "está feliz con"],
  angry: ["😠", "está enojado con"],
  bored: ["🥱", "está aburrido de"],
  cry: ["😭", "está llorando por"],
  laugh: ["😂", "se ríe de"],
  pout: ["😙", "hace pucheros por"],
  baka: ["🤓", "llamó baka a"],
  bonk: ["🔨", "le dio un bonk a"],
  wave: ["👋", "saludó a"],
  nod: ["🙂", "asintió a"],
  shrug: ["🤷", "se encogió de hombros ante"],
  nope: ["🙅", "le dijo que no a"],
  thumbsup: ["👍", "le levantó el pulgar a"],
  handshake: ["🤝", "le dio un apretón de manos a"],
  handhold: ["🫶", "le tomó la mano a"],
  highfive: ["🙌", "chocó los cinco con"],
  dance: ["💃", "baila con"],
  run: ["🏃", "corre con"],
  sleep: ["😴", "duerme con"],
  yawn: ["🥱", "bosteza mirando a"],
  lurk: ["👀", "acecha a"],
  stare: ["👁️", "mira fijamente a"],
  think: ["🤔", "piensa en"],
  facepalm: ["🤦", "hace facepalm por"],
  tableflip: ["🪑", "volcó la mesa por"],
  shoot: ["🔫", "le disparó (de broma) a"],
  yeet: ["🌀", "lanzó por los aires a"],
  peck: ["😙", "le dio un piquito a"],
};


function objetivo(m, sender) {
  const ctx = m?.message?.extendedTextMessage?.contextInfo;
  return ctx?.mentionedJid?.[0] || ctx?.participant || sender;
}

export default Object.entries(REACCIONES).map(([nombre, [emoji, verbo]]) => ({
  command: [nombre],
  category: "reacciones",
  description: `${emoji} Reacción anime: ${verbo.replace(/^(le|se|está|hace|llamó|mordió|baila|corre|duerme|bosteza|acecha|mira|piensa|volcó|lanzó|saludó|asintió|chocó)/, "")}.`,
  execute: async (ctx) => {
    const { sock, m, from, sender, enviartexto } = ctx;
    const target = objetivo(m, sender);
    const video = await obtenerReaccion(nombre);
    if (!video) return enviartexto("⚠️ No hay GIF disponible ahora mismo. Prueba en unos segundos.");
    await sock.sendMessage(
      from,
      {
        video,
        mimetype: "video/mp4",
        gifPlayback: true,
        caption: `${emoji} @${numeroDe(sender)} ${verbo} @${numeroDe(target)}`,
        mentions: [sender, target],
      },
      { quoted: m }
    );
  },
}));
