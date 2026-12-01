/** Copyright (C) 2026 riokuroxi-svg · SPDX-License-Identifier: AGPL-3.0-only · ver LICENSE y NOTICE */
import { igual, esVerdad } from "./ayuda.mjs";
import menu, { paginarLineas, paginasCatalogo } from "../plugins/info/allmenu.js";
import { commands } from "../pluginLoader.js";

export const pruebas = [
  ["allmenu divide sin perder comandos ni partir líneas", () => {
    const lineas = Array.from({ length: 100 }, (_, i) => `comando-${i}`);
    const paginas = paginarLineas(lineas, 70);
    esVerdad(paginas.length > 1 && paginas.every((p) => p.length <= 70), "páginas acotadas");
    igual(paginas.join("\n").split("\n"), lineas, "todos los nombres y el orden");
  }],
  ["allmenu pagina el catálogo y conserva el prefijo", () => {
    const grupos = [{ titulo: "Pruebas", emoji: "🧪", comandos: Array.from({ length: 500 }, (_, i) => ({ nombre: `x${i}` })) }];
    const paginas = paginasCatalogo(grupos, "!");
    esVerdad(paginas.length > 1, "debe crear varias páginas");
    esVerdad(paginas.join("\n").includes("!x499"), "falta el último comando");
  }],
  ["allmenu devuelve texto si la imagen falla y valida la página", async () => {
    const guardado = new Map(commands);
    try {
      commands.clear();
      const plugin = { command: ["ejemplo"], carpeta: "utils" };
      commands.set("ejemplo", plugin);
      const enviados = [];
      const contexto = { comando: "allmenu", args: ["1"], PREFIX: ".", from: "prueba", m: {}, enviartexto: async (t) => enviados.push(t), sock: { sendMessage: async () => { throw new Error("imagen no disponible"); } } };
      await menu.execute(contexto);
      esVerdad(enviados[0].includes(".ejemplo"), "se perdió el respaldo de texto");
      await menu.execute({ ...contexto, args: ["999"] });
      esVerdad(enviados[1].includes("página(s)"), "página fuera de rango");
    } finally { commands.clear(); for (const [k,v] of guardado) commands.set(k,v); }
  }],
];
