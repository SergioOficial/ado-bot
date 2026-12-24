# Mapa del porteo desde Shin-MD

_Generado el 2026-12-24 comparando los comandos de [Shin-MD](https://github.com/riokuroxi-svg/Shin-MD) con los registrados hoy en este bot._

- Comandos en Shin: **234**
- Ya existen en este bot (al menos con un nombre): **153**
- Pendientes de portar o de descartar: **81**

«Ya existe» no significa «igual»: este bot puede tener el mismo comando con menos cosas.
Cada comando que se porta se reescribe al formato de plugin de este bot y se apunta abajo.

## Portados a mano (con cabecera de procedencia)

| Comando | Archivo en el bot | Qué se corrigió al portarlo |
|---|---|---|
| `qr` | `plugins/utils/qr.js` | el QR se dibuja en el bot; antes dependía de api.qrserver.com |
| `morse` / `demorse` | `plugins/utils/morse.js` | dice cuántos grupos no reconoce en vez de tragárselos |
| `encuesta` | `plugins/utils/encuesta.js` + `lib/encuestas.js` | quiz nativo y voto múltiple; el secreto de 32 bytes y el nodo `meta polltype=creation` |
| `say` | `plugins/utils/say.js` | reenvía la foto/vídeo citado con pie de foto y menciona de verdad |
| `read` / `readvo` | `plugins/utils/read.js` | desenvuelve también ViewOnceV2 y dice cuándo el archivo ya caducó |
| `recordar` / `olvidar` | `plugins/utils/recordar.js` + `lib/recordatorios.js` | avisos en la base: sobreviven al reinicio (antes era un setTimeout) |
| `warn` / `warns` / `delwarn` / `setwarnlimit` | `plugins/admin/warn.js` + `lib/grupo.js` | el objetivo se busca también por número escrito; la expulsión dice si ocurrió de verdad |
| `kick` | `plugins/admin/kick.js` | no echa a administradores ni a dueños aunque se escriba el número a mano |
| `promote` / `demote` | `plugins/admin/promote.js` | comprueba que WhatsApp aplicó el cambio antes de decir «hecho» |
| `hidetag` | `plugins/admin/hidetag.js` | aviso a todos con las menciones ocultas |
| `antilink` | `plugins/admin/antilink.js` | Este bot no lo tenía; borra enlaces de grupo y avisa si le falta ser admin |
| `get` | `plugins/utils/get.js` + `lib/red-segura.js` | solo el dueño, con filtro de IPs privadas, DNS y sin seguir redirecciones |
| `pfp` | `plugins/utils/pfp.js` | si la foto es privada lo dice; no manda una imagen de relleno |
| `wastalk` | `plugins/utils/wastalk.js` | solo lo público (existe, estado, foto); respeta la privacidad |
| `setstatus` | `plugins/owner/setbotbio.js` | ya existía: solo se añadió el nombre de Shin al mismo plugin (`updateProfileStatus`). |
| `setusername` | `plugins/owner/setbotname.js` | ya existía: nombre añadido; el comando sigue guardando el nombre en `db.settings`. |
| `setpfp` / `setimage` | `plugins/owner/setbotpp.js` | ya existía: nombres añadidos. |
| `setbanner` | `plugins/owner/setbotlogo.js` | ya existía como logo del menú: nombre añadido. |
| `setprefix` | `plugins/owner/setprefix.js` | nuevo: el prefijo se guarda en la base (`lib/ajustes.js`) y el router lo lee en cada mensaje, así que no hay que reiniciar. Rechaza letras, espacios y más de dos caracteres. |
| `self` | `plugins/owner/self.js` | nuevo: modo privado. Encendido, el router ignora en silencio a quien no sea dueño (no contesta ni gasta cuota). |
| `setlink` | `plugins/owner/setlink.js` | nuevo: el enlace que sale en el menú; se exige http(s) y se puede restablecer. |
| `setchannel` | `plugins/owner/setchannel.js` | nuevo: acepta el enlace del canal o su identificador y lo usa el menú al compartir. |
| `setowner` | `plugins/owner/setowner.js` | nuevo: añade dueños por bot sin poder quedarse sin ninguno (los de `OWNERS` siguen mandando). |
| `logout` | `plugins/owner/logout.js` | nuevo, solo para sub-bots: cierra la sesión, borra las credenciales y no vuelve a arrancar solo. |
| `bot on/off` | `plugins/admin/bot.js` | el apagado lo respeta el router, no cada plugin |
| `link` / `revoke` | `plugins/admin/link.js` | si el grupo no tiene enlace, se crea en vez de dar error |
| `setgpname` / `setgpdesc` / `setgpbanner` | `plugins/admin/setgp.js` | comprueban en `groupMetadata` que el cambio se aplicó |
| `pin` / `unpin` | `plugins/admin/pin.js` | avisa del tope de 7 días de WhatsApp |
| `count` / `topcount` / `topinactive` | `plugins/admin/actividad-grupo.js` + `lib/actividad.js` | contador propio topado a 1000 personas por grupo |
| `gp` | `plugins/admin/groupinfo.js` | ficha del grupo con lo que el bot tiene activado |
| `setdesc`…`setbirth` y sus borrados | `plugins/perfil/ficha.js` | valida la fecha de verdad (rechaza 32/13/9999) |
| `level` / `lboard` | `plugins/perfil/level.js` | una sola curva (100 × nivel), no una nueva |
| `afk` | `plugins/perfil/afk.js` | avisa al mencionar con límite de 10 min por chat y se quita al escribir |
| `health` `runtime` `status` `lid` `cache` `infobot` | `plugins/info/estado.js` | datos medidos (RAM, encendido, tamaños), no inventados |
| `allmenu` / `menucat` | `plugins/info/allmenu.js` | la lista se genera leyendo los plugins cargados |
| `weekly` / `monthly` | `plugins/economia/recompensas.js` | campos nuevos (`lastWeekly`, `lastMonthly`): no se reinicia la racha de `.daily` |
| `ppt` / `roulette` / `casino` | `plugins/economia/apuestas.js` | ruleta europea de verdad con pagos ×2 y ×36 |
| `coffer` | `plugins/economia/coffer.js` | lo guardado no lo toca `.rob`; sin intereses (no se fabrica dinero) |
| `crypto` | `plugins/utils/consultas.js` + `lib/consultas.js` | CoinGecko en vivo (probado): dólares y pesos con cambio de 24 h |
| `letra` | `plugins/utils/consultas.js` | lyrics.ovh (probado); si no hay letra lo dice, no inventa |
| `acortar` | `plugins/utils/enlaces-utils.js` | is.gd (probado), sin claves ni páginas intermedias |
| `tourl` | `plugins/utils/enlaces-utils.js` | uguu.se (probado). Se descartaron 0x0.st (cerró subidas por spam de bots), catbox (rechaza servidores) y tmpfiles (solo medios) |
| `botinfo` | `plugins/owner/bot-info.js` | versión, cliente, prefijos y dueños de la config real |
| `blocklist` | `plugins/owner/bot-info.js` | lee `fetchBlocklist` de WhatsApp |
| `block` / `unblock` | `plugins/owner/bot-info.js` | tras bloquear se comprueba contra la lista real |
| `getplugin` | `plugins/owner/bot-info.js` | solo nombres simples (sin rutas); se niega si pasa de 25 KB |
| `nuevo` / `delplugin` | `plugins/owner/nuevo.js` | escribe un plugin que ya responde; borrar pide confirmación |
| `newsletter` / `canales` | `plugins/owner/canales.js` | se apuntan por evento: este cliente no tiene `sock.chats` |
| `fix` (endurecido) | `plugins/owner/fix.js` | guarda parche y pide confirmación si hay cambios sin subir |
| **anti-ban** (cola, ritmo, calentamiento, vigilante) | `lib/antiban.js` | puerto de `src/network/queue.js`, `src/core/engine/throttler.js`, `src/network/health.js` y `src/services/watchdog.js`: una cola para todo, jitter gaussiano, tope diario que sube por días, pausa por riesgo y reconexión con tope de intentos |
| `warmup` / `antiban` | `plugins/owner/antiban.js` | el tope y el riesgo a la vista; solo lectura |
| **guía rápida del menú** y crédito | `lib/menu-ayuda.js` + `plugins/info/menu.js` | leyenda de símbolos y crédito de Shin-MD tal cual; las marcas Ⓓ/Ⓐ/Ⓟ salen de los plugins cargados |
| **botones nativos** | `lib/botones.js` + `lib/wa-nodes.js` | de `src/commands/interactive.js` y `src/lib/wa-nodes.js`: lista desplegable, hoja inferior para >3 botones, nodos binarios, sin envoltorio `viewOnceMessage` |
| **álbumes nativos** | `lib/album.js` | de `src/lib/album.js`: varias fotos en una tarjeta (`albumMessage` + `messageAssociation`), con la lista revisada antes de gastar envíos |
| `compat` | `plugins/owner/compat.js` | de `cmds/owner/compat.js`: cuatro pruebas numeradas (texto, botones, hoja inferior, álbum) para saber qué no lee el teléfono |
| `subir` | `plugins/owner/subir.js` | de `cmds/owner/subir.js`: escribir un archivo desde WhatsApp con la ruta encerrada en el repo y `.git/` protegido |
| `eval` | `plugins/owner/evaluar.js` | de `cmds/owner/exec.js` (`.e`): ejecutar JavaScript y ver el resultado, con la salida recortada |
| `restart` (relevo) + `scripts/vigia.mjs` + `scripts/supervisor.mjs` | `plugins/owner/restart.js` | de `cmds/owner/restart.js` y `scripts/{vigia,supervisor}.mjs`: el bot se levanta solo y no se queda apagado tras reiniciar |

## Gacha

Los comandos de `plugins/gacha/` siguen el mismo esquema que usa **YukiBot-MD**
(https://github.com/iamDestroy/YukiBot-MD, MIT): tiro con reserva de 20 s y
caducidad de 60 s, reclamo por cita, colección por páginas, ranking del grupo y
ficha con dueño y puesto. La implementación está escrita sobre la arquitectura
de este bot (`ctx`, `db.chats`, `lib/botones.js`), no copiada: el archivo de
personajes se lee una vez y se cachea, y las búsquedas y descargas tienen plazo
y presupuesto propios (ver `lib/gacha.js`).

## Pendientes por categoría

### anime (2)

| Comando | En Shin | Nombres |
|---|---|---|
| ppcouple | `cmds/anime/ppcouple.js` | ppcouple, ppcp |
| rankings-anime | `cmds/anime/rankings-anime.js` | rankings-anime |

### downloads (5)

| Comando | En Shin | Nombres |
|---|---|---|
| deezer | `cmds/downloads/deezer.js` | deezer, dzr, deezermusic |
| gdrive | `cmds/downloads/gdrive.js` | gdrive, drive |
| soundcloud | `cmds/downloads/soundcloud.js` | soundcloud |
| twitter | `cmds/downloads/twitter.js` | twitter, x |
| ytdlp | `cmds/downloads/ytdlp.js` | ytdlp, ytdl |

### economy (6)

| Comando | En Shin | Nombres |
|---|---|---|
| adventure | `cmds/economy/adventure.js` | adventure, aventura |
| dungeon | `cmds/economy/dungeon.js` | dungeon, mazmorra |
| invoke | `cmds/economy/invoke.js` | invoke, ritual, invocar |
| slot | `cmds/economy/slot.js` | slot |
| slut | `cmds/economy/slut.js` | slut, prostituirse |
| transfer | `cmds/economy/transfer.js` | transfer |

### fun (1)

| Comando | En Shin | Nombres |
|---|---|---|
| fax | `cmds/fun/fax.js` | fax |

### gacha (17)

| Comando | En Shin | Nombres |
|---|---|---|
| buychar | `cmds/gacha/buychar.js` | buychar, buyc, buycharacter |
| charimage | `cmds/gacha/charimage.js` | charimage, waifuimage, cimage, wimage |
| delclaimmsg | `cmds/gacha/delclaimmsg.js` | delclaimmsg, resetclaimmsg |
| deletefav | `cmds/gacha/deletefav.js` | deletefav, delfav |
| deletewaifu | `cmds/gacha/deletewaifu.js` | deletewaifu, delchar, delwaifu |
| favboard | `cmds/gacha/favboard.js` | favboard, favtop, favoritetop |
| gachainfo | `cmds/gacha/gachainfo.js` | gachainfo, ginfo, infogacha |
| giveallharem | `cmds/gacha/giveallharem.js` | giveallharem |
| givechar | `cmds/gacha/givechar.js` | givechar, givewaifu, regalar |
| haremshop | `cmds/gacha/haremshop.js` | haremshop, wshop, tiendawaifus |
| removesale | `cmds/gacha/removesale.js` | removesale, removerventa |
| robwaifu | `cmds/gacha/robwaifu.js` | robwaifu, robarwaifu |
| serieinfo | `cmds/gacha/serieinfo.js` | serieinfo, ainfo, animeinfo |
| serielist | `cmds/gacha/serielist.js` | serielist, slist, animelist |
| setclaimmsg | `cmds/gacha/setclaimmsg.js` | setclaimmsg, setclaim |
| setfavourite | `cmds/gacha/setfavourite.js` | setfavourite, setfav |
| trade | `cmds/gacha/trade.js` | trade, intercambiar |

### games (5)

| Comando | En Shin | Nombres |
|---|---|---|
| adivina | `cmds/games/adivina.js` | adivina |
| demo | `cmds/games/demo.js` | demo |
| kuro | `cmds/games/kuro.js` | kuro |
| nuevos | `cmds/games/nuevos.js` | nuevos |
| ttt | `cmds/games/ttt.js` | ttt |

### group (7)

| Comando | En Shin | Nombres |
|---|---|---|
| autotraducir | `cmds/group/autotraducir.js` | autotraducir, autotrad, autotr |
| evento | `cmds/group/evento.js` | evento |
| guardar | `cmds/group/guardar.js` | guardar |
| limpieza | `cmds/group/limpieza.js` | limpieza |
| setgoodbye | `cmds/group/setgoodbye.js` | setgoodbye |
| setwelcome | `cmds/group/setwelcome.js` | setwelcome |
| silencio | `cmds/group/silencio.js` | silencio, silenciarusuario, mute, silenciar |

### main (1)

| Comando | En Shin | Nombres |
|---|---|---|
| terminos | `cmds/main/terminos.js` | terminos |

### media (1)

| Comando | En Shin | Nombres |
|---|---|---|
| audioeffects | `cmds/media/audioeffects.js` | audioeffects, audioeffect, bass, nightcore, slow, robot, reverse, blown |

### nsfw (6)

| Comando | En Shin | Nombres |
|---|---|---|
| danbooru | `cmds/nsfw/danbooru.js` | danbooru, dbooru |
| gelbooru | `cmds/nsfw/gelbooru.js` | gelbooru, gbooru |
| reactions | `cmds/nsfw/reactions.js` | reactions, anal, violar, cum, undress, encuerar, fuck, coger, spank, nalgada, lickpussy, fap, paja, grope, sixnine, 69, suckboobs, grabboobs, blowjob, mamada, bj, boobjob, yuri, tijeras, footjob, cummouth, cumshot, handjob, lickass, lickdick, fingering, creampie, facesitting, deepthroat, thighjob, bondage, pegging, futanari, futa, yaoi, bukkake, orgy, orgia, squirt, squirting |
| rule34 | `cmds/nsfw/rule34.js` | rule34, r34, rule |
| xnxx | `cmds/nsfw/xnxx.js` | xnxx |
| xvideos | `cmds/nsfw/xvideos.js` | xvideos |

### owner (4)

| Comando | En Shin | Nombres |
|---|---|---|
| control-bots | `cmds/owner/control-bots.js` | control-bots |
| resetsignal | `cmds/owner/resetsignal.js` | resetsignal |
| setmenu | `cmds/owner/setmenu.js` | setmenu |
| subircookies | `cmds/owner/subircookies.js` | subircookies |

### profile (2)

| Comando | En Shin | Nombres |
|---|---|---|
| afktime | `cmds/profile/afktime.js` | afktime |
| divorce | `cmds/profile/divorce.js` | divorce |

### raíz (3)

| Comando | En Shin | Nombres |
|---|---|---|
| antistatus | `cmds/antistatus.js` | antistatus |
| events | `cmds/events.js` | events |
| gachareserved | `cmds/gachareserved.js` | gachareserved |

### socket (1)

| Comando | En Shin | Nombres |
|---|---|---|
| setcurrency | `cmds/socket/setcurrency.js` | setcurrency, setbotcurrency |

### stickers (13)

| Comando | En Shin | Nombres |
|---|---|---|
| addsticker | `cmds/stickers/addsticker.js` | addsticker, stickeradd |
| delmeta | `cmds/stickers/delmeta.js` | delmeta, delstickermeta |
| delpack | `cmds/stickers/delpack.js` | delpack |
| delsticker | `cmds/stickers/delsticker.js` | delsticker, stickerdel |
| getpack | `cmds/stickers/getpack.js` | getpack, pack, stickerpack |
| newpack | `cmds/stickers/newpack.js` | newpack, newstickerpack |
| packlist | `cmds/stickers/packlist.js` | packlist, stickerpacks |
| qc | `cmds/stickers/qc.js` | qc |
| setpackdesc | `cmds/stickers/setpackdesc.js` | setpackdesc, setstickerpackdesc, packdesc |
| setpackname | `cmds/stickers/setpackname.js` | setpackname, setstickerpackname, packname |
| setpackprivate | `cmds/stickers/setpackprivate.js` | setpackprivate, setpackpriv, packprivate |
| setpackpublic | `cmds/stickers/setpackpublic.js` | setpackpublic, setpackpub, packpublic |
| stiksound | `cmds/stickers/stiksound.js` | stiksound, sks, stickerconsonido |

### utils (7)

| Comando | En Shin | Nombres |
|---|---|---|
| benchdl | `cmds/utils/benchdl.js` | benchdl |
| carbon | `cmds/utils/carbon.js` | carbon, codigoimg, codeimg |
| deepseek | `cmds/utils/deepseek.js` | deepseek, ds, deepthink, reasoning, r1 |
| fotolive | `cmds/utils/fotolive.js` | fotolive |
| githubstalk | `cmds/utils/githubstalk.js` | githubstalk, ghstalk, gh |
| hd | `cmds/utils/hd.js` | hd, enhance, remini |
| ptv | `cmds/utils/ptv.js` | ptv |
