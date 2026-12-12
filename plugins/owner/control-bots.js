/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Control de sub-bots: encender/apagar la creación y fijar el límite.
 * El estado vive en data/control-subbots.json y sobrevive reinicios.
 */

import { leerControl, guardarControl } from "../../lib/control-subbots.js";

const estadoTexto = (control) => (control.enabled ? "ACTIVADO" : "DESACTIVADO");

export default [
  {
    command: ["desactivarbots"],
    isOwner: true,
    category: "owner",
    description: "Desactiva la creación de nuevos sub-bots.",
    execute: async ({ enviartexto }) => {
      guardarControl({ enabled: false });
      return enviartexto("⛔ *CREACIÓN DE SUBBOTS DESACTIVADA*\n\nNo se permiten nuevas conexiones.");
    },
  },
  {
    command: ["activarbots"],
    isOwner: true,
    category: "owner",
    description: "Vuelve a activar la creación de sub-bots.",
    execute: async ({ enviartexto }) => {
      const control = guardarControl({ enabled: true });
      return enviartexto(`✅ *CREACIÓN DE SUBBOTS ACTIVADA*\n\nLímite actual: *${control.limit}* bots.`);
    },
  },
  {
    command: ["botlimit", "limitesubbots"],
    isOwner: true,
    category: "owner",
    description: "Fija el máximo de sub-bots permitidos (1 a 50).",
    execute: async ({ args, enviartexto, PREFIX }) => {
      const valor = Number(String(args[0] ?? "").trim());
      if (!Number.isInteger(valor) || valor < 1 || valor > 50) {
        return enviartexto(`Escribe un número entre *1* y *50*.\n> Ejemplo: *${PREFIX}botlimit 5*`);
      }
      const control = guardarControl({ limit: valor });
      return enviartexto(
        `✅ *LÍMITE DE SUBBOTS ACTUALIZADO*\n\nMáximo permitido: *${control.limit}* bots.\nEstado: *${estadoTexto(control)}*.`
      );
    },
  },
];
