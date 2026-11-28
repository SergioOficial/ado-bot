# Panel web de sub-bots (GitHub Pages + Botkeep)

El panel web se publica en GitHub Pages y la API privada corre dentro del mismo proceso de Ado-Bot en Botkeep. Botkeep proporciona HTTPS y reenvía las peticiones al puerto asignado al servidor.

## Seguridad y almacenamiento

- GitHub Pages solo publica HTML/CSS/JavaScript; no ejecuta rutas backend ni guarda secretos.
- Las sesiones Baileys permanecen en `sub/SubBots/<numero>/` y las configuraciones existentes en `sub/SubConfigs/`. Ambas están ignoradas por Git.
- No subir `creds.json`, `app-state-sync-key`, tokens ni el contenido de `.env` al repositorio. Una carpeta con punto no vuelve privados sus archivos.
- La API exige un token aleatorio de al menos 32 caracteres, compara el secreto en tiempo constante, limita el tamaño JSON, limita solicitudes por IP y acepta únicamente los orígenes CORS autorizados.
- El panel conserva el token solo en `sessionStorage` del navegador; al cerrar la pestaña/sesión se descarta.

## 1. Variables privadas en Botkeep

En **Environment / Ambiente** conserva las variables que ya usa Ado-Bot y añade o corrige estas:

```env
PANEL_API_TOKEN=UN_SECRETO_ALEATORIO_NUEVO_DE_64_CARACTERES
PANEL_CORS_ORIGIN=https://sergiooficial.github.io,https://ado.bot-keep.xyz
PANEL_OWNER_NUMBER=5358090650
```

Genera el secreto en Termux o en un entorno Node.js de confianza:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

No publiques ni compartas el secreto. Como Botkeep asigna `SERVER_PORT` automáticamente, el código prioriza esa variable y escucha en `0.0.0.0`. No configures manualmente `PANEL_API_PORT=8787` ni uses `PANEL_API_HOST=127.0.0.1` para este despliegue: el runtime de Botkeep decide el puerto y la API debe aceptar el proxy del dominio.

El origen de GitHub Pages se conserva para el panel ya publicado. El origen `https://ado.bot-keep.xyz` queda autorizado para la futura interfaz servida desde el dominio de Botkeep. Los valores de CORS son orígenes, sin rutas ni barra final.

## 2. Dominio HTTPS de Botkeep

En Botkeep → Domains, habilita el acceso web/HTTPS y configura el alias `ado`. La dirección pública esperada es:

`https://ado.bot-keep.xyz`

El puerto de red asignado (en este servidor, actualmente `61223`) no se coloca como URL de API: Botkeep lo conecta internamente mediante `SERVER_PORT`. Si Botkeep cambia la asignación, el código seguirá usando el valor runtime.

## 3. GitHub Pages

El workflow `.github/workflows/pages.yml` publica automáticamente `web/` al hacer push a `main`. En GitHub abre **Settings → Pages** y confirma que el origen sea **GitHub Actions**.

URL actual del panel: https://sergiooficial.github.io/ado-bot/

En la pantalla de conexión del panel usa como URL HTTPS de API `https://ado.bot-keep.xyz` cuando el alias esté activo y el proceso actualizado esté ejecutándose en Botkeep. Introduce el token privado nuevo. No pegues el token en GitHub ni en chats.

## 4. Funciones disponibles

- Ver el inventario y estado real de sub-bots.
- Pedir un código de vinculación y consultarlo desde el panel.
- Iniciar una sesión ya vinculada.
- Eliminar un sub-bot y su sesión (acción irreversible).

El HTML original `codes.html` incluía campos avanzados (botname, moneda, banner, etc.) y rutas `/ver-configs` y `/edit-bot`, pero esos campos no existen en el esquema operativo actual de `subconfig_<numero>.json`. No se muestran como si se guardaran: primero habría que definir qué partes del núcleo deben consumir cada ajuste.

## 5. Comprobaciones

Después de actualizar el repositorio y reiniciar Ado-Bot, comprueba el endpoint HTTPS desde un navegador o Termux. La API exige autorización:

```bash
curl -i https://ado.bot-keep.xyz/api/health \
  -H "Authorization: Bearer $PANEL_API_TOKEN"
```

Una respuesta `200` con JSON `{"ok":true,...}` confirma que el proxy HTTPS alcanza la API. `401` indica token incorrecto; `502/503` suele indicar que la aplicación no está escuchando en `SERVER_PORT` o que aún no terminó de iniciar.
