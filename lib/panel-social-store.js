/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Mensajería privada y perfiles del panel. Persistencia exclusiva del VPS.
 * Las imágenes se limitan a JPEG/PNG/WebP y se guardan como data URLs.
 */
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

const FILE = path.resolve(process.cwd(), "data", "panel-social.json");
let state = null;
let queue = Promise.resolve();
const blank = () => ({ profiles: {}, conversations: {} });
async function load() {
  if (state) return state;
  await mkdir(path.dirname(FILE), { recursive: true });
  try { state = JSON.parse(await readFile(FILE, "utf8")); }
  catch (e) { if (e.code !== "ENOENT") throw e; state = blank(); await persist(); }
  state.profiles ||= {}; state.conversations ||= {};
  return state;
}
async function persist() {
  const tmp = FILE + "." + randomUUID() + ".tmp";
  await writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
  await rename(tmp, FILE);
}
function mutate(fn) {
  const run = queue.then(async () => { await load(); const out = await fn(state); await persist(); return out; });
  queue = run.catch(() => {});
  return run;
}
const safeProfile = (p = {}) => ({ displayName: p.displayName || "", bio: p.bio || "", avatar: p.avatar || "" });
export async function getProfile(id) { await load(); return safeProfile(state.profiles[id]); }
export async function setProfile(id, input) {
  const displayName = String(input.displayName || "").trim().slice(0, 32);
  const bio = String(input.bio || "").trim().slice(0, 160);
  const avatar = String(input.avatar || "");
  if (avatar && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar) || avatar.length > 1_400_000))
    throw Object.assign(new Error("La foto debe ser PNG, JPG o WebP y pesar menos de 1 MB."), { status: 400 });
  return mutate(s => { s.profiles[id] = { displayName, bio, avatar }; return safeProfile(s.profiles[id]); });
}
function pair(a, b) { return [a, b].sort().join(":"); }
export async function listConversations(userId, users) {
  await load();
  const byId = new Map(users.map(u => [u.id, u]));
  return Object.entries(state.conversations).filter(([key]) => key.split(":").includes(userId)).map(([key, messages]) => {
    const otherId = key.split(":").find(x => x !== userId);
    const other = byId.get(otherId);
    const last = messages[messages.length - 1];
    return { userId: otherId, username: other?.username || "Cuenta", profile: safeProfile(state.profiles[otherId]), lastMessage: last?.text || (last?.image ? "📷 Foto" : ""), updatedAt: last?.createdAt || "" };
  }).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function getMessages(userId, otherId) {
  await load();
  if (!otherId || otherId === userId) throw Object.assign(new Error("Destinatario no válido."), { status: 400 });
  return (state.conversations[pair(userId, otherId)] || []).slice(-100).map(m => ({ ...m }));
}
export async function sendMessage(userId, otherId, input) {
  if (!otherId || otherId === userId) throw Object.assign(new Error("Destinatario no válido."), { status: 400 });
  const text = String(input.text || "").trim().slice(0, 2000);
  const image = String(input.image || "");
  if (!text && !image) throw Object.assign(new Error("Escribe un mensaje o adjunta una foto."), { status: 400 });
  if (image && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 1_400_000))
    throw Object.assign(new Error("La foto debe ser PNG, JPG o WebP y pesar menos de 1 MB."), { status: 400 });
  return mutate(s => {
    const messages = s.conversations[pair(userId, otherId)] ||= [];
    const item = { id: randomUUID(), from: userId, text, image, createdAt: new Date().toISOString() };
    messages.push(item);
    if (messages.length > 500) messages.splice(0, messages.length - 500);
    return item;
  });
}
