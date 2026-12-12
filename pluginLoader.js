/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

const PLUGINS_DIR = path.join(process.cwd(), "plugins");
export const commands = new Map();
export const events = new Map(); // 👈 Nuevo: Almacén de eventos

export async function loadPlugins() {
  commands.clear();
  events.clear();
  
  if (!fs.existsSync(PLUGINS_DIR)) fs.mkdirSync(PLUGINS_DIR, { recursive: true });

  console.log("🔌 Cargando plugins...");

  async function readFolder(folderPath) {
    const files = fs.readdirSync(folderPath);
    for (const file of files) {
      const fullPath = path.join(folderPath, file);
      if (fs.lstatSync(fullPath).isDirectory()) {
        await readFolder(fullPath);
      } else if (file.endsWith(".js")) {
        try {
          const mod = await import(pathToFileURL(fullPath).href + `?t=${Date.now()}`);
          const cargado = mod.default;
          if (!cargado) continue;

          // Un archivo puede exportar un solo plugin o una lista. La lista
          // permite agrupar familias de comandos (reacciones, juegos) sin
          // crear decenas de archivos que repiten el mismo molde.
          const definiciones = Array.isArray(cargado) ? cargado : [cargado];

          for (const plugin of definiciones) {
            if (!plugin) continue;

            // De qué carpeta sale cada plugin: lo usa el menú para agrupar por
            // categoría sin tener que mantener una lista a mano.
            plugin.carpeta ||= path.basename(path.dirname(fullPath));
            plugin.archivo ||= file.replace(/\.js$/, "");

            // Si es un comando
            if (plugin.command) {
              const cmds = Array.isArray(plugin.command) ? plugin.command : [plugin.command];
              for (const cmd of cmds) commands.set(String(cmd).toLowerCase(), plugin);

              // `menuNames` son nombres que se muestran en el menú como si
              // fueran comandos independientes, pero ejecutan este mismo plugin.
              // Evita duplicar un handler para cada alias visible.
              if (Array.isArray(plugin.menuNames)) {
                for (const nombre of plugin.menuNames) {
                  const clave = String(nombre || "").toLowerCase().trim();
                  if (!clave || commands.has(clave)) continue;
                  const vista = { ...plugin, command: [clave], aliases: [], menuNames: undefined };
                  commands.set(clave, vista);
                }
              }
            }

            // Si es un evento (ej. welcome, antilink)
            if (plugin.event) {
              if (!events.has(plugin.event)) events.set(plugin.event, []);
              events.get(plugin.event).push(plugin);
            }
          }
        } catch (err) {
          console.error(`❌ Error cargando ${file}:`, err.message);
        }
      }
    }
  }

  await readFolder(PLUGINS_DIR);
  console.log(`🔌 Comandos: ${commands.size} | Eventos: ${events.size}\n`);
}
