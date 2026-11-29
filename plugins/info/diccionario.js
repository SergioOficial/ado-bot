const BASE = "https://es.wiktionary.org";

function limpiar(texto = "") {
  return String(texto)
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\\s+/g, " ")
    .trim();
}

async function consultar(url) {
  const respuesta = await fetch(url, {
    headers: {
      "accept": "application/json",
      "user-agent": "Ado-Bot/1.0 (diccionario; https://github.com/SergioOficial/ado-bot)"
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!respuesta.ok) {
    if (respuesta.status === 404) return null;
    throw new Error(`Wikcionario respondió HTTP ${respuesta.status}`);
  }
  return respuesta.json();
}

function extraerEtimologia(extracto = "") {
  const coincidencia = extracto.match(
    /={2,4}\\s*(?:Etimología|Etimologia)\\s*={2,4}([\\s\\S]*?)(?=\\n={2,4}[^=]|$)/i
  );
  if (!coincidencia) return "";
  return limpiar(coincidencia[1].replace(/\\[\\[(?:[^|\\]]*\\|)?([^\\]]+)\\]\\]/g, "$1"))
    .slice(0, 420);
}

export default {
  command: ["diccionario", "significado", "definir"],
  execute: async (ctx) => {
    const { sock, from, m, args = [], PREFIX = "." } = ctx;
    const palabra = args.join(" ").trim().replace(/\\s+/g, " ");

    if (!palabra) {
      return sock.sendMessage(from, {
        text: `📚 *DICCIONARIO ADO*\\n\\nEscribe una palabra después del comando.\\n\\n✧ Ejemplo: *${PREFIX}diccionario serendipia*\\n✧ También: *${PREFIX}significado palabra*`
      }, { quoted: m });
    }

    if (palabra.length > 70 || /[\\r\\n]/.test(palabra)) {
      return sock.sendMessage(from, { text: "⚠️ Escribe una palabra o expresión de hasta 70 caracteres." }, { quoted: m });
    }

    const termino = palabra.toLocaleLowerCase("es");
    const encoded = encodeURIComponent(termino);

    try {
      const [definiciones, pagina] = await Promise.all([
        consultar(`${BASE}/api/rest_v1/page/definition/${encoded}`),
        consultar(`${BASE}/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&titles=${encoded}&format=json&formatversion=2`)
      ]);

      const paginas = pagina?.query?.pages || [];
      const extracto = paginas[0]?.extract || "";
      const etimologia = extraerEtimologia(extracto);

      // Prioriza el apartado en español; si no existe, muestra la entrada
      // disponible y deja claro el idioma en que está documentada.
      const grupos = definiciones
        ? Object.entries(definiciones).flatMap(([codigo, entradas]) =>
            (Array.isArray(entradas) ? entradas : []).map((entrada) => ({ ...entrada, codigo }))
          )
        : [];
      const elegido = grupos.find((x) => x.codigo === "es") || grupos[0];

      if (!elegido?.definitions?.length && !etimologia) {
        return sock.sendMessage(from, {
          text: `🔎 No encontré una entrada fiable para *${palabra}*.\\n\\nPrueba con otra escritura o una forma más sencilla.`
        }, { quoted: m });
      }

      const idioma = elegido?.language || (grupos[0]?.language) || "No especificado";
      const categoria = elegido?.partOfSpeech || "No especificada";
      const sentidos = (elegido?.definitions || []).slice(0, 3);
      const lineas = [
        `📚 *DICCIONARIO ADO*`,
        `🔤 *Palabra:* ${palabra}`,
        `🌎 *Idioma de la entrada:* ${idioma}`,
        `🧩 *Categoría:* ${categoria}`,
        "",
        "*📖 Significado:*"
      ];

      if (sentidos.length) {
        sentidos.forEach((sentido, i) => {
          const definicion = limpiar(sentido.definition || sentido.glosses?.join("; ") || "");
          if (definicion) lineas.push(`${i + 1}. ${definicion.slice(0, 360)}`);
        });
      } else {
        lineas.push("No se encontró una definición estructurada.");
      }

      const ejemplo = sentidos.flatMap((s) => s.examples || []).map((x) =>
        typeof x === "string" ? limpiar(x) : limpiar(x?.text || x?.example || "")
      ).find(Boolean);

      if (etimologia) {
        lineas.push("", `🧬 *Origen / etimología:* ${etimologia}`);
      } else {
        lineas.push("", "🧬 *Origen / etimología:* No aparece documentado en esta entrada.");
      }

      lineas.push("", `💬 *Ejemplo:* ${ejemplo || `«Hoy aprendí qué significa la palabra ${termino}».`}`);
      lineas.push("", "_Fuente: Wikcionario (Wikimedia). La información puede variar según el idioma y la acepción._");

      return sock.sendMessage(from, { text: lineas.join("\\n") }, { quoted: m });
    } catch (error) {
      console.error("[diccionario] Error consultando Wikcionario:", error?.message || error);
      return sock.sendMessage(from, {
        text: "⚠️ No pude consultar el diccionario ahora. Comprueba la conexión del servidor e inténtalo de nuevo en unos segundos."
      }, { quoted: m });
    }
  }
};
