/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
export default {
  command: ["cafe", "café", "☕"],
  execute: async (ctx) => {
    const { enviartexto } = ctx;
    await enviartexto(`Toma tu Café ☕`);
  }
};