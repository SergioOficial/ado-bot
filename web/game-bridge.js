/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
(() => {
  const allowed = new Set(["tetris", "snake", "memoria", "papel", "generala", "cerito", "ajedrez2"]);
  window.AdoGames = {
    submit: async (game, score) => {
      if (!allowed.has(game)) return;
      try {
        const response = await fetch("/api/games/score", {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ game, score })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "No se pudo guardar el récord");
        window.parent.postMessage({ type: "ado-game-score", game, score: data.personalBest }, location.origin);
        return data;
      } catch (error) {
        console.warn("[Ado Games] No se pudo registrar la puntuación:", error.message);
      }
    }
  };
})();
