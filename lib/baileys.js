/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * lib/baileys.js — un solo lugar decide de qué paquete sale el cliente.
 *
 * Todo el bot importa el cliente desde aquí, nunca del paquete directamente.
 * Así cambiar de motor es editar una línea (o una variable de entorno) y no
 * tocar veinte archivos.
 *
 *   Por defecto: @whiskeysockets/baileys  (oficial, 7.3.1)
 *   Respaldo:    @itsliaaa/baileys        (fork, si el oficial no está)
 *
 * Se cambió al oficial el 26-dic-2026: el fork va por detrás del protocolo y
 * desde el 17-dic el servidor dejó de aceptar la forma vieja del nodo `biz`
 * (ver lib/wa-nodes.js). El oficial 7.3.1 trae además los seis avisos de
 * seguridad de esa versión, uno de ellos con claves que acababan en el log.
 *
 * Para volver al fork sin tocar código:
 *   BAILEYS_PACKAGE=@itsliaaa/baileys npm start
 */

const PREFERIDO = process.env.BAILEYS_PACKAGE || "@whiskeysockets/baileys";
const OFICIAL = "@whiskeysockets/baileys";

let modulo = null;
let paqueteUsado = null;
let errorPreferido = null;

if (PREFERIDO) {
  try {
    const importado = await import(PREFERIDO);
    // Ado-Baileys publica CommonJS. En ESM, import() lo entrega dentro de
    // `default`; Baileys ESM conserva sus exports nombrados en el namespace.
    modulo = importado.default && typeof importado.default === "object"
      ? importado.default
      : importado;
    paqueteUsado = PREFERIDO;
  } catch (err) {
    errorPreferido = err;
  }
}

if (!modulo) {
  try {
    const importado = await import(OFICIAL);
    modulo = importado.default && typeof importado.default === "object"
      ? importado.default
      : importado;
    paqueteUsado = OFICIAL;
    if (errorPreferido) {
      console.warn(`⚠️  No se pudo cargar "${PREFERIDO}" (${errorPreferido.message}).`);
      console.warn(`⚠️  Usando "${OFICIAL}".`);
    }
  } catch (err) {
    console.error("❌ No hay ningún cliente de WhatsApp instalado.");
    console.error("   Ejecuta: npm install");
    throw err;
  }
}

// Lo que usa el bot. Si algún día falta uno, salta aquí y no a mitad de un
// comando.
const NECESARIOS = [
  "DisconnectReason",
  "useMultiFileAuthState",
  "makeCacheableSignalKeyStore",
  "fetchLatestBaileysVersion",
  "fetchLatestWaWebVersion",
  "downloadMediaMessage",
  "downloadContentFromMessage",
  "proto",
  "generateWAMessageFromContent",
  "generateWAMessage",
  "prepareWAMessageMedia",
];

const faltantes = NECESARIOS.filter((n) => modulo[n] === undefined);
if (faltantes.length) {
  console.error(`❌ ${paqueteUsado} no exporta: ${faltantes.join(", ")}`);
  console.error("   El bot no puede arrancar con ese paquete.");
  process.exit(1);
}

export const paquete = paqueteUsado;

export const {
  DisconnectReason,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  downloadMediaMessage,
  downloadContentFromMessage,
  proto,
  generateWAMessageFromContent,
  generateWAMessage,
  prepareWAMessageMedia,
  WA_DEFAULT_EPHEMERAL,
  Browsers,
  isJidGroup,
  jidNormalizedUser,
  getContentType,
  // Opcionales: ninguno está en NECESARIOS porque dependen del paquete. Si no
  // hay ninguno de los dos, `lib/wa-nodes.js` usa su propio nodo `biz`.
  //   7.2+ (oficial actual)  getBizNodeForMessage
  //   forks                  getBizBinaryNode
  getBizNodeForMessage,
  getBizBinaryNode,
} = modulo;

export default modulo.default;
