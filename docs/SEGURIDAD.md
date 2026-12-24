# Seguridad: qué está tapado y qué no

Este documento dice, sin adornos, qué se comprueba antes de tocar la red o el
disco y qué sigue siendo responsabilidad de quien monta el bot. Si algo de aquí
no se cumple, es un fallo: ábrelo.

## Enlaces que llegan por WhatsApp

Todo lo que el bot pide a Internet por un enlace que escribió un usuario pasa
por `lib/red-segura.js`:

| Comprobación | Por qué |
| --- | --- |
| Solo `http` y `https` | `file://`, `gopher://` y compañía no tienen nada que hacer aquí |
| Sin credenciales en la URL | `http://usuario:clave@host/` esconde el destino real |
| IP privada, loopback, enlace local, CGNAT, multicast | `127.0.0.1`, `192.168.x.x`, `169.254.169.254` (metadatos de la nube) |
| Nombres internos | `localhost`, `*.local`, `*.internal`, `metadata.google.internal` |
| DNS resuelto y validado | un dominio público puede resolver a una IP privada |
| Sin redirecciones | un `302` desde un dominio legítimo hacia `127.0.0.1` es el truco de siempre |
| Tope de tamaño y plazo | 5 MB y 20 s por defecto; se corta la lectura aunque el `content-length` mienta |

Los comandos que lo usan: `.get`/`.fetch`, y desde esta versión `.mediafire` y
`.apk`. En `.mediafire` además se exige que el host sea de Mediafire —mirando el
hostname ya validado, no el texto del enlace— y el archivo se descarga y se
manda como buffer: si se pasara la URL, quien la sirve podría cambiarla después
por otra cosa. En `.apk` el enlace que recibe WhatsApp se valida igual (host de
Aptoide y `https`).

## Archivos que llegan por WhatsApp

`.sticker` acepta imágenes y vídeos de cualquiera. Antes de pasarlos a
`wa-sticker-formatter` se mira la cabecera (`lib/sticker-seguro.js`) y se
rechazan **ASF/WMA, ICNS, HEIF/AVIF y JPEG XL**, que son los contenedores donde
el detector de tipos de esa librería (`file-type` 16) tiene avisos abiertos de
bucle infinito. Un archivo así dejaba el proceso girando.

## Órdenes al sistema

- `.exec` es de owner y ejecuta lo que le pidan: es una puerta abierta **a
  propósito**. Si no sabes lo que estás haciendo, no lo uses.
- `ffmpeg` (`.tts`) se lanza con `execFile` y una lista de argumentos: ninguna
  comilla o `;` de un nombre de archivo puede convertirse en una orden.

## Dependencias

`npm audit --omit=dev --audit-level=high` es una puerta del CI. Hasta el
23-dic-2026 quedaban **dos avisos moderados**, los dos en la misma cadena:

```
file-type · moderado · 13.0.0 - 21.3.0   (viene dentro de wa-sticker-formatter)
wa-sticker-formatter · moderado · >=2.0.0
```

No había arreglo sin cambiar de librería: `file-type` corrigió el problema en
la 21, que cambiaba la API y rompía `wa-sticker-formatter` 4.x. Forzarla con
`overrides` se probó y rompía la creación de stickers (`_getMimeType`), así que
se tapó por el lado de la entrada (`lib/sticker-seguro.js`). Al actualizar las
dependencias el 24-dic-2026, `wa-sticker-formatter` pasó a `5.0.0` y
`file-type` a `21.3.4`, cerrando también esos dos avisos: hoy el árbol de
producción está en **0 vulnerabilidades**. Se conserva la validación de
cabeceras como defensa ante cambios futuros.

El cierre de los avisos altos de `cheerio`, `parse5`, `domutils`,
`htmlparser2`, `css-select`, `css-what` y `axios` se documenta al final de este
archivo.

Lo que sí se forzó con `overrides`, con las pruebas y el humo en verde:

| Paquete | Antes | Ahora | Por qué |
| --- | --- | --- | --- |
| `axios` (anidado) | 0.21.4 | 1.21.0 | avisos de SSRF/CSRF y fuga de credenciales |
| `minimatch` | 3.0.8 | 3.1.5 | ReDoS por comodines repetidos |
| `image-size` | 1.2.1 | 2.1.0 | bucles infinitos con JXL, HEIF e ICNS |

Resultado: **de 9 avisos (8 altos, 1 moderado) a 2 moderados**, y ninguno alto.

## Lo que NO cubre esto

- Nada de esto se ha probado contra WhatsApp real: el envío y la vinculación se
  validan con la suite, no con un teléfono.
- Las APIs de terceros (Aptoide, los servicios de descargas) se dan por buenas:
  si una devuelve algo malicioso, el bot se lo cree.
- El bot corre con el usuario del sistema que lo arranca. En Termux es el tuyo.

## Cierre de avisos altos de `cheerio` y `axios` (24-dic-2026)

Autor: Roxi <riokuroxi@gmail.com>

Los avisos que hicieron fallar el job `dependencias · sin avisos altos` venían
de la cadena de `cheerio@1.2.0` y de `axios`:

| Paquete | Rango afectado | Aviso |
| --- | --- | --- |
| `domutils` | `<=4.0.2` | Agotamiento de CPU y desbordamiento de pila con documentos anidados (`GHSA-42h4-gpjh-8xhf` y otros cinco) |
| `htmlparser2` | `3.4.0 - 10.1.0` | Depende de `domutils` |
| `parse5` | `7.0.0 - 8.1.0` | Denegación de servicio por pares bajos mal formados (`GHSA-wp8c-jm64-5g84`) |
| `css-select` | `<=6.0.0` | Depende de `css-what` y `domutils` |
| `css-what` | `2.0.0 - 8.0.0` | Inyección de delimitadores CSS y desbordamiento de pila |
| `axios` | `1.0.0 - 1.21.1` | Omisión de `allowAbsoluteUrls` (`GHSA-26pv-57r2-4g6r`) |

`npm audit fix --force` proponía bajar `cheerio` a `0.22.0`: dejaba 7 avisos y
rompía `cheerio.load`, así que se descartó.

### Overrides en `package.json`

Se elevaron `axios` a `^1.23.0` (dependencia directa y `"axios": "$axios"`) y
se fijaron en `overrides` las versiones parcheadas de la cadena HTML/CSS:

| Paquete | Valor | Motivo |
| --- | --- | --- |
| `parse5` | `^8.1.1` | Fuera del rango afectado |
| `parse5-parser-stream` | `^8.1.1` | Alineada con `parse5` 8.x |
| `parse5-htmlparser2-tree-adapter` | `^8.0.2` | Alineada con `parse5` 8.x |
| `htmlparser2` | `^12.0.0` | Usa `domutils` 4.x parcheado |
| `domutils` | `^4.1.2` | Fuera del rango afectado |
| `css-select` | `^7.0.0` | Fuera del rango afectado |
| `css-what` | `^8.1.0` | Fuera del rango afectado |
| `cheerio-select` | `2.1.0` | Fijación exacta del objetivo de la capa de compatibilidad |

Los `overrides` previos (`sharp`, `minimatch`, `image-size`, `mime`, `libsignal`)
se conservaron sin cambios. La actualización del lockfile dejó además
`wa-sticker-formatter` en `5.0.0` y `file-type` en `21.3.4`, cerrando los dos
avisos moderados que antes quedaban abiertos.

### Capa de compatibilidad de `cheerio-select`

`cheerio-select@2.1.0` se fija de forma exacta en `overrides` y `scripts/patch-cheerio-select.cjs` (ejecutado en `postinstall`) adapta **los dos builds, ESM y CommonJS**, a la generación de dependencias fijada en `package.json`:

1. `_compileToken` → `_compileUnsafe` (nuevo punto de entrada de `css-select@7`).
2. `filters`, `pseudos` y `aliases`: tablas de extensión retiradas de `css-select`, provistas como objetos vacíos.
3. `DomUtils.isTag` (retirado en `domutils@4`): sustituido por `esTag`, comprobación equivalente sobre `node.type`, tanto en llamadas como en referencias `.filter(...)`.

**Por qué existe y por qué no basta con «actualizar cheerio»:** `cheerio@1.2.0` (23-ene-2026) y `cheerio-select@2.1.0` son las últimas versiones publicadas. Los avisos de la cadena siguen abiertos en upstream sin release: [cheerio#5852](https://github.com/cheeriojs/cheerio/issues/5852), [cheerio#5650](https://github.com/cheeriojs/cheerio/issues/5650), [cheerio-select#1305](https://github.com/cheeriojs/cheerio-select/issues/1305) y [cheerio-select#1307](https://github.com/cheeriojs/cheerio-select/issues/1307). El [PR #1210](https://github.com/cheeriojs/cheerio-select/pull/1210) (mergeado el 10-oct-2026) ya contiene **exactamente estos tres cambios** en `main`, pero todavía no se ha publicado. Esta capa es un **backport controlado de una corrección ya aceptada aguas arriba**, no un cambio improvisado ni un fork de `cheerio-select`.

**Controles y verificación:** es idempotente, valida la sintaxis de cada build en un archivo temporal con extensión `.mjs`/`.cjs` antes de reemplazarlo y falla con un mensaje explícito si upstream modifica las referencias esperadas (*fail-closed*). La prueba dedicada `pruebas/cheerio-compat.test.mjs` comprueba tras `bash scripts/dependencias.sh` la versión fijada, los dos builds, la idempotencia y el funcionamiento real de selectores en CommonJS y ESM; el CI añade `npm audit --omit=dev --audit-level=high` en 0 y la suite completa.

**Criterio de retirada:** cuando upstream publique una release con #1210 y las dependencias corregidas de #5852, se retiran el override exacto de `cheerio-select`, los overrides de la cadena HTML/CSS que dejen de ser necesarios y este script de `postinstall`.

### Resultado

`npm ci`, `npm audit --omit=dev --audit-level=high` → **0 vulnerabilidades**;
suite, humo, `auditar`, `verificar-lock-git`, sintaxis, imports y `eslint` en
verde; CI completo `success` (run `51471897654`, todos los jobs en verde).
