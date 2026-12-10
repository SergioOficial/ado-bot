/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import { SunoAPI } from "sunoapi-sdk";

let client;
function suno() {
  const apiKey = String(process.env.SUNO_API_KEY || "").trim();
  if (!apiKey) throw new Error("El administrador debe configurar SUNO_API_KEY en el entorno del VPS.");
  if (!client) client = new SunoAPI({ apiKey, timeoutMs: 60_000, maxRetries: 2, retryDelayMs: 900 });
  return client;
}

function callbackUrl() {
  const raw = String(process.env.SUNO_CALLBACK_URL || "https://ado.bot-keep.xyz/api/suno/webhook").trim();
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error("SUNO_CALLBACK_URL no contiene una URL válida."); }
  if (parsed.protocol !== "https:") throw new Error("SUNO_CALLBACK_URL debe utilizar HTTPS.");
  return parsed.toString();
}

export function procesarWebhookSuno(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Contenido de webhook inválido.");
  }
  return suno().handleWebhook(payload);
}

export async function generarMusica(promptValue, options = {}) {
  const prompt = String(promptValue || "").trim();
  if (prompt.length < 4) throw new Error("Describe la canción con al menos 4 caracteres.");
  if (prompt.length > 3000) throw new Error("La descripción no puede superar los 3000 caracteres.");
  const style = String(options.style || "").trim().slice(0, 1000);
  const instrumental = options.instrumental === true;
  const api = suno();
  const created = await api.music.generate({
    prompt,
    ...(style ? { style } : {}),
    customMode: false,
    instrumental,
    model: SunoAPI.Model.V6,
    callBackUrl: callbackUrl(),
  });
  const taskId = created?.taskId || created?.data?.taskId;
  if (!taskId) throw new Error("Suno no devolvió el identificador de la generación.");
  const record = await api.waitForMusic(taskId);
  const tracks = record?.response?.sunoData || record?.response?.data || record?.data?.response?.sunoData || [];
  const track = Array.isArray(tracks) ? tracks.find(item => item?.audioUrl || item?.audio_url) : null;
  const audioUrl = track?.audioUrl || track?.audio_url;
  if (!audioUrl) {
    const detail = record?.errorMessage || record?.error || record?.msg;
    throw new Error(detail ? String(detail).slice(0, 240) : "Suno terminó sin devolver un enlace de audio.");
  }
  let parsed;
  try { parsed = new URL(audioUrl); } catch { throw new Error("Suno devolvió un enlace de audio inválido."); }
  if (parsed.protocol !== "https:") throw new Error("Suno devolvió un enlace de audio no seguro.");
  return {
    taskId,
    title: String(track.title || "Canción generada").slice(0, 120),
    audioUrl: parsed.toString(),
    duration: Number(track.duration || 0) || null,
    imageUrl: track.imageUrl || track.image_url || null,
  };
}
