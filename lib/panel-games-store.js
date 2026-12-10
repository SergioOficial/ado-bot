/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";

const dir = path.resolve(process.cwd(), "data");
const file = path.join(dir, "panel-games.json");
let queue = Promise.resolve();
const RULES = {
  tetris: { label: "Tetris", order: "desc", unit: "puntos" },
  snake: { label: "Snake", order: "desc", unit: "puntos" },
  memoria: { label: "Memoria", order: "asc", unit: "segundos" },
  papel: { label: "Piedra, papel o tijera", order: "desc", unit: "victorias" },
  generala: { label: "Generala", order: "desc", unit: "puntos" },
  cerito: { label: "Cerito", order: "desc", unit: "victorias" },
  ajedrez2: { label: "Ajedrez", order: "desc", unit: "victorias" },
};
function cleanGame(value) {
  const id = String(value || "").toLowerCase();
  return Object.hasOwn(RULES, id) ? id : null;
}
async function readStore() {
  try {
    const data = JSON.parse(await readFile(file, "utf8"));
    return data && typeof data === "object" && data.records && typeof data.records === "object"
      ? data : { version: 1, records: {} };
  } catch (error) {
    if (error.code !== "ENOENT") console.error("⚠️ No se pudo leer el ranking:", error.message);
    return { version: 1, records: {} };
  }
}
async function writeStore(data) {
  await mkdir(dir, { recursive: true });
  const temp = file + ".tmp";
  await writeFile(temp, JSON.stringify(data), { mode: 0o600 });
  await rename(temp, file);
}
function serialize(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}
export async function gameLeaderboard(gameId, limit = 100) {
  const game = cleanGame(gameId);
  if (!game) throw new Error("Juego no válido.");
  const data = await readStore();
  const rows = Object.values(data.records)
    .filter((row) => row.game === game)
    .sort((a, b) => RULES[game].order === "asc"
      ? a.score - b.score || a.updatedAt - b.updatedAt
      : b.score - a.score || a.updatedAt - b.updatedAt)
    .slice(0, Math.max(1, Math.min(100, Number(limit) || 100)));
  return { game, label: RULES[game].label, order: RULES[game].order, unit: RULES[game].unit, rows };
}
export async function submitGameScore(user, gameId, scoreValue) {
  return serialize(async () => {
    const game = cleanGame(gameId);
    if (!game) throw new Error("Juego no válido.");
    const score = Number(scoreValue);
    if (!Number.isSafeInteger(score) || score < 0 || score > 10_000_000) throw new Error("Puntuación no válida.");
    const data = await readStore();
    const key = game + ":" + user.id;
    const previous = data.records[key];
    const better = !previous || (RULES[game].order === "asc" ? score < previous.score : score > previous.score);
    if (better) {
      data.records[key] = {
        game, userId: user.id, username: String(user.username || "Jugador").slice(0, 32),
        score, updatedAt: Date.now(),
      };
      await writeStore(data);
    }
    return { accepted: true, personalBest: data.records[key].score, improved: better };
  });
}
