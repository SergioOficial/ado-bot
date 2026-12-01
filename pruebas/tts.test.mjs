/** riokuroxi-svg · Copyright (C) 2026 riokuroxi-svg · SPDX-License-Identifier: AGPL-3.0-only */
import axios from "axios";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import tts from "../plugins/utils/tts.js";
import { esVerdad, igual } from "./ayuda.mjs";

export const pruebas = [
  ["tts convierte con ffmpeg y conserva el respaldo MP3 si falta", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ado tts "));
    const bin = path.join(dir, "ffmpeg");
    const registro = path.join(dir, "args.json");
    const originalGet = axios.get, originalPath = process.env.PATH;
    const mensajes = [];
    try {
      fs.writeFileSync(bin, `#!${process.execPath}\nconst fs=require('fs');const a=process.argv.slice(2);fs.writeFileSync(${JSON.stringify(registro)},JSON.stringify(a));fs.writeFileSync(a[a.length-1],'ogg');\n`, { mode: 0o755 });
      process.env.PATH = dir;
      axios.get = async () => ({ data: Buffer.from("mp3") });
      const ctx = { sock: { sendMessage: async (_jid, contenido) => mensajes.push(contenido) }, from: "chat", m: { key: {} }, args: ["hola"], enviartexto: async () => {}, config: { prefix: ["."] } };
      await tts.execute(ctx);
      const args = JSON.parse(fs.readFileSync(registro, "utf8"));
      esVerdad(args[2].endsWith(".mp3") && !args[2].includes('"'), "entrada sin comillas literales");
      esVerdad(args.at(-1).endsWith(".ogg") && !args.at(-1).includes('"'), "salida sin comillas literales");
      igual(mensajes.find((m) => m.audio)?.ptt, true, "audio convertido");
      fs.unlinkSync(bin);
      mensajes.length = 0;
      await tts.execute(ctx);
      igual(mensajes.find((m) => m.audio)?.mimetype, "audio/mpeg", "alternativa MP3");
    } finally {
      axios.get = originalGet;
      if (originalPath === undefined) delete process.env.PATH; else process.env.PATH = originalPath;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }],
];
