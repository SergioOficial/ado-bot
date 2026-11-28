# Panel privado de sub-bots (Botkeep)

El panel y su API se sirven desde el mismo dominio HTTPS de Botkeep. Todos los usuarios deben iniciar sesión; el servidor valida la cuenta y emite una cookie firmada HttpOnly, Secure y SameSite=Strict. La cookie dura 7 días y se elimina al cerrar sesión.

## Variables privadas en Botkeep

Configura estas variables en **Environment**. Nunca las guardes en GitHub ni las pegues en chats:

```env
PANEL_LOGIN_USERNAME=Sergio Dev
PANEL_LOGIN_PASSWORD=CAMBIA_ESTA_POR_UNA_CONTRASENA_LARGA
PANEL_SESSION_SECRET=SECRETO_ALEATORIO_DE_64_CARACTERES
PANEL_CORS_ORIGIN=https://ado.bot-keep.xyz
PANEL_OWNER_NUMBER=5358090650
```

Genera el secreto de sesión desde Termux:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

La contraseña se configura solo en Botkeep. No se incluye en el repositorio ni en el JavaScript del navegador. Una contraseña corta como `ser12ser` es fácil de adivinar; úsala únicamente de forma provisional y cámbiala por una frase larga y exclusiva. Si aun así se configura provisionalmente, colócala solo en `PANEL_LOGIN_PASSWORD` del entorno privado.

No necesitas configurar `PANEL_API_TOKEN`: el panel ya no solicita ni expone el token API en el navegador. No configures manualmente `SERVER_PORT`, `PANEL_API_PORT` ni `PANEL_API_HOST`; Botkeep asigna el puerto runtime.

## Acceso

- Página informativa: `https://ado.bot-keep.xyz/`
- Inicio de sesión y administración: `https://ado.bot-keep.xyz/codes`
- Usuario inicial: `Sergio Dev`
- La contraseña es la que configures en `PANEL_LOGIN_PASSWORD`.

La sesión se verifica en el servidor. Hay límite de intentos de login, límite general por IP y las acciones de sub-bots requieren sesión válida. Las sesiones Baileys permanecen en `sub/SubBots/` dentro del VPS; nunca subir credenciales a GitHub.

## Funciones

- Ver inventario y estado de sub-bots.
- Vincular números mediante código.
- Iniciar sesiones ya vinculadas.
- Eliminar un sub-bot y su sesión (acción irreversible).

## Cuentas, Premium y billetera CUP

El registro es público desde `/codes`. Cada usuario elige un nombre (3–24 caracteres) y una contraseña de al menos 10 caracteres. Las contraseñas se guardan con scrypt y sal aleatoria; la sesión se firma en el VPS y dura 7 días.

- El propietario se crea/actualiza desde `PANEL_LOGIN_USERNAME` y `PANEL_LOGIN_PASSWORD` en el arranque.
- El propietario y las cuentas con rol `staff` reciben Premium automáticamente. Solo el propietario puede promover o retirar staff.
- Las cuentas nuevas empiezan como usuario gratuito, con 0 CUP y 0 ADO.
- CUP y ADO son saldos internos independientes; no representan automáticamente dinero bancario ni una conversión de divisas.
- Las recargas CUP admiten Transfermóvil, EnZona, PayPal, Zelle, transferencia internacional, Binance Pay y Otro. El usuario envía importe, método, referencia y un enlace/detalle verificable del comprobante.
- Una recarga queda pendiente. El propietario o staff puede aprobarla/rechazarla; solo al aprobarla se acredita el saldo CUP y se registra el movimiento.
- Los datos se guardan en `data/panel-store.json` en el VPS. La carpeta `data/` está ignorada por Git. Haz copias de seguridad privadas del directorio `data/`.

El panel no muestra ni inventa datos de pago del destinatario. Configura y comunica tus datos oficiales de cobro por separado antes de aceptar recargas. No compartas claves privadas ni números completos de tarjetas en el campo de comprobante.

## Rutas del panel

El servidor del VPS publica la web por rutas independientes dentro del mismo dominio:

- `/`: página pública de Ado-Bot.
- `/login`: acceso y registro.
- `/profile`: perfil y estado de la cuenta.
- `/wallet`: saldos CUP/ADO, recargas e historial.
- `/staff`: revisión de recargas y gestión de staff (según permisos).
- `/bots`: administración de sub-bots.
- `/codes`: ruta antigua; redirige a `/login`.

Estas son rutas del mismo dominio, no subdominios separados. Las páginas protegidas requieren la cookie de sesión firmada y la API vuelve a comprobar los permisos en el servidor.
