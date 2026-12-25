/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Pokémon para Ado-Bot. Datos de especies: PokéAPI (pokeapi.co).
 */
import { enviarConBotones, rapido, lista } from "../../lib/botones.js";

const API = "https://pokeapi.co/api/v2";
const BALL_COST = 2500;
const BERRY_COST = 1200;
const SPECIES_MAX = 1025;
const title = (s) => String(s || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const money = (n) => "¥" + Number(n || 0).toLocaleString("es-ES");
// Ilustración oficial de cada especie alojada en el repositorio público de sprites de PokéAPI.
const artworkUrl = (id) => "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/" + Number(id) + ".png";
const rnd = (n) => Math.floor(Math.random() * n);
const ensure = (db, id) => {
  db.users ||= {};
  const u = db.users[id] ||= {};
  u.pokemon ||= { box: [], balls: 10, berries: 5, eggs: [], coinsSpent: 0 };
  const p = u.pokemon;
  p.box ||= []; p.eggs ||= []; p.balls ??= 10; p.berries ??= 5;
  return p;
};
const persist = (db) => db.saveDatabase?.();
async function sendPokemonCard(ctx, pokemon, buttons = []) {
  const { sock, from, m } = ctx;
  const caption = `📘 *${title(pokemon.nickname || pokemon.name)}* (#${pokemon.id})\nNivel: ${levelOf(pokemon)} · XP: ${pokemon.xp || 0}/${xpNeed(pokemon)}\nTipos: ${(pokemon.types || []).join(" / ")}\n❤️ ${pokemon.stats?.hp || 0} · ⚔️ ${pokemon.stats?.atk || 0} · 🛡️ ${pokemon.stats?.def || 0} · ⚡ ${pokemon.stats?.spd || 0}\n\n🎨 Ilustración oficial · PokéAPI Sprites`;
  const response = await fetch(artworkUrl(pokemon.id), { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("No pude descargar la imagen del Pokémon.");
  const image = Buffer.from(await response.arrayBuffer());
  await sock.sendMessage(from, { image, mimetype: "image/png", caption }, { quoted: m });
  if (buttons.length) return send(ctx, "¿Qué quieres hacer con tu Pokémon?", buttons);
}
async function poke(id) {
  const res = await fetch(`${API}/pokemon/${id}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error("PokéAPI no está disponible ahora.");
  return res.json();
}
function stats(data) {
  const s = Object.fromEntries(data.stats.map((x) => [x.stat.name, x.base_stat]));
  return { hp: s.hp, atk: s.attack, def: s.defense, spd: s.speed };
}
function levelOf(p) { return Math.max(1, Number(p.level || 1)); }
function xpNeed(p) { return levelOf(p) * 100; }
function levelUp(p) {
  let up = false;
  while ((p.xp || 0) >= xpNeed(p) && p.level < 100) {
    p.xp -= xpNeed(p); p.level++; up = true;
  }
  return up;
}
function getPokemon(p, query) {
  const q = String(query || "").trim().toLowerCase();
  return p.box.find((x) => String(x.id) === q || x.name.toLowerCase() === q || x.nickname?.toLowerCase() === q);
}
function hatchReady(p) {
  const now = Date.now();
  const ready = p.eggs.filter((e) => e.hatchesAt <= now);
  if (!ready.length) return [];
  p.eggs = p.eggs.filter((e) => e.hatchesAt > now);
  for (const egg of ready) p.box.push({ ...egg.pokemon, caughtAt: now, level: 1, xp: 0 });
  return ready;
}
function prefix(ctx) { return String(ctx.PREFIX || ctx.config?.prefix?.[0] || "."); }
async function send(ctx, text, buttons = []) {
  if (buttons.length && ctx.sock?.sendMessage && ctx.from) {
    return enviarConBotones(ctx.sock, ctx.from, { texto: text, titulo: "Pokémon · Ado-Bot", pie: "Atrapa · Entrena · Intercambia", botones: buttons, cita: ctx.m });
  }
  return ctx.enviartexto(text);
}
const menuButtons = (pre) => [
  rapido("🔎 Buscar Pokémon", pre + "pokemon"),
  rapido("🎒 Mi Pokébox", pre + "pokebox"),
  lista("⚡ Centro Pokémon", [{ title: "Acciones", rows: [
    { id: pre + "huevopokemon", title: "🥚 Recibir huevo", description: "Consigue un huevo para incubar" },
    { id: pre + "poketienda", title: "🛒 Pokétienda", description: "Bolas, bayas e incubadoras" },
    { id: pre + "pinfo", title: "⏱️ Mis esperas", description: "Consulta tus tiempos" },
    { id: pre + "toppokemon", title: "🏆 Clasificación", description: "Entrenadores destacados" }
  ] }])
];

export default {
  carpeta: "pokemon",
  command: ["pokemon","poke","buscarpokemon","atrapar","capturarpokemon","huevo","huevopokemon","pokebox","pokedex","pinfo","pokemoninfo","pokalimentar","alimentarpokemon","pokentrenar","entrenarpokemon","pokevolucionar","evolucionarpokemon","pokebatalla","duelopokemon","poketrade","intercambiopokemon","poketienda","pokeshop","toppokemon","rankingpokemon","topbatallas","rankingbatallas","poketop"],
  execute: async (ctx) => {
    const { sender, comando, args = [], db, enviartexto } = ctx;
    const pre = prefix(ctx);
    const p = ensure(db, sender);
    const hatched = hatchReady(p);
    const announce = hatched.length ? "🥚✨ ¡Eclosionó " + hatched.map((e) => e.pokemon.name).join(", ") + "! Revisa tu /pokebox.\n\n" : "";
    const done = async (message, buttons = []) => { persist(db); return send(ctx, announce + message, buttons); };

    if (["pokemon","poke","buscarpokemon"].includes(comando)) {
      if (p.wild && p.wild.expires > Date.now() && !args[0]) return done("⚠️ Ya tienes un Pokémon salvaje delante. ¡Atrápalo primero con /atrapar!");
      let id = rnd(SPECIES_MAX) + 1;
      let data;
      try { data = await poke(id); } catch (e) { return done("❌ " + e.message); }
      p.wild = { id: data.id, name: data.name, expires: Date.now() + 30000, stats: stats(data), types: data.types.map((t) => t.type.name), sprite: data.sprites.front_default };
      return done(`🌿 *¡Un Pokémon salvaje apareció!*

✨ *${title(data.name)}* · #${data.id}
🔰 Tipo: ${p.wild.types.join(" / ")}
⏳ Tienes 30 segundos de protección para atraparlo.

Usa */atrapar* antes de que escape.`, [rapido("🔴 ¡Lanzar Poké Ball!", pre + "capturarpokemon"), rapido("🎒 Mi Pokébox", pre + "pokebox")]);
    }
    if (["atrapar","capturarpokemon"].includes(comando)) {
      if (!p.wild || p.wild.expires < Date.now()) { p.wild = null; return done("💨 No hay ningún Pokémon protegido para ti. Usa /pokemon para buscar otro."); }
      if (p.balls < 1) return done("❌ No tienes Poké Balls. Visita /poketienda.");
      p.balls--;
      const wild = p.wild; p.wild = null;
      const chance = Math.min(0.92, 0.42 + (p.berries > 0 ? 0.12 : 0));
      if (Math.random() > chance) return done(`💨 ¡${title(wild.name)} escapó! Te queda(n) ${p.balls} Poké Ball(s).`);
      const data = await poke(wild.id).catch(() => null);
      p.box.push({ id: wild.id, name: wild.name, level: 1, xp: 0, stats: wild.stats, types: wild.types, caughtAt: Date.now(), sprite: data?.sprites?.front_default });
      return done(`🎉 *¡Capturaste a ${title(wild.name)}!*

📘 N.º ${wild.id} · Nivel 1
🔴 Poké Balls restantes: ${p.balls}
🎒 Tu colección tiene ${p.box.length} Pokémon.`, [rapido("🎒 Ver Pokébox", pre + "pokebox"), rapido("🌿 Buscar otro", pre + "pokemon")]);
    }
    if (["huevo","huevopokemon"].includes(comando)) {
      if (p.eggs.length >= 3) return done("🥚 Ya tienes 3 huevos incubándose. Espera a que nazcan.");
      const id = rnd(SPECIES_MAX) + 1;
      const legendary = [144,145,146,150,151,249,250,251,384,385,386,493,643,644,646,716,717,718,888,889,1007,1008].includes(id);
      const duration = legendary ? 2 * 60 * 60 * 1000 : (5 + rnd(11)) * 60 * 1000;
      const data = await poke(id).catch(() => null);
      p.eggs.push({ hatchesAt: Date.now() + duration, pokemon: { id, name: data?.name || "misterioso-" + id, stats: data ? stats(data) : { hp:50,atk:50,def:50,spd:50 }, types: data?.types?.map(t=>t.type.name)||["normal"], sprite: data?.sprites?.front_default } });
      return done(`🥚 *¡Recibiste un huevo Pokémon!*

⏳ Incubación: ${Math.round(duration / 60000)} minutos
🧺 Huevos incubándose: ${p.eggs.length}/3
> El Pokémon aparecerá en tu Pokébox cuando se complete la incubación y vuelvas a interactuar con el bot.`, [rapido("🥚 Ver esperas", pre + "pinfo"), rapido("🎒 Mi Pokébox", pre + "pokebox")]);
    }
    if (["pokebox","pokedex"].includes(comando)) {
      if (!p.box.length) return done("🎒 *Tu Pokébox está vacía.*\nUsa /pokemon para encontrar tu primer Pokémon.", menuButtons(pre));
      const rows = p.box.slice(-20).reverse().map((x) => ({ title: `#${x.id} ${title(x.nickname || x.name)} · Nv.${levelOf(x)}`, description: `XP ${x.xp || 0}/${xpNeed(x)} · ${(x.types||[]).join("/")}`, id: pre + "pinfo " + x.id }));
      return done(`🎒 *POKÉBOX* · ${p.box.length} Pokémon\n` + p.box.slice(-12).reverse().map((x) => `• #${x.id} ${title(x.nickname || x.name)} · Nv.${levelOf(x)}`).join("\n") + "\n\nSelecciona uno para consultar sus datos.", [lista("📖 Ver Pokémon", [{ title: "Tu colección", rows }]), rapido("🌿 Buscar", pre + "pokemon")]);
    }
    if (["pinfo","pokemoninfo"].includes(comando)) {
      const target = args[0] ? getPokemon(p,args[0]) : null;
      const eggs = p.eggs.map(e => Math.max(0,Math.ceil((e.hatchesAt-Date.now())/60000))+" min");
      if (target) {
        persist(db);
        try { return await sendPokemonCard(ctx, target, [rapido("🍓 Alimentar", pre+"pokalimentar "+target.id), rapido("🏋️ Entrenar", pre+"pokentrenar "+target.id)]); }
        catch (error) { return done("❌ No pude enviar la imagen PNG: " + error.message); }
      }
      return done(`⏱️ *TUS ESPERAS*\n🥚 Huevos: ${eggs.length ? eggs.join(", ") : "ninguno"}\n🔴 Poké Balls: ${p.balls}\n🍓 Bayas: ${p.berries}\n🎒 Pokémon: ${p.box.length}`, menuButtons(pre));
    }
    if (["pokalimentar","alimentarpokemon","pokentrenar","entrenarpokemon","pokevolucionar","evolucionarpokemon"].includes(comando)) {
      const target = getPokemon(p,args[0]);
      if (!target) return done("❌ Indica el número o nombre de un Pokémon de tu Pokébox.");
      if (["pokalimentar","alimentarpokemon"].includes(comando)) {
        if (!p.berries) return done("🍓 No tienes bayas. Compra en /poketienda.");
        p.berries--; target.xp = (target.xp||0) + 20;
      } else if (["pokentrenar","entrenarpokemon"].includes(comando)) {
        target.xp = (target.xp||0) + 35 + rnd(16);
        target.stats.atk += 1; target.stats.hp += 2;
      } else {
        const next = await fetch(`${API}/pokemon-species/${target.id}/`, { signal: AbortSignal.timeout(8000) }).then(r=>r.json()).catch(()=>null);
        const evo = next?.evolution_chain?.url ? await fetch(next.evolution_chain.url,{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).catch(()=>null) : null;
        const find = (node, id) => { if(node.species.url.endsWith(`/${id}/`)) return node.evolves_to[0]?.species?.name; for(const n of node.evolves_to||[]){const f=find(n,id);if(f)return f;} return null; };
        const evolved = evo ? find(evo.chain,target.id) : null;
        if (!evolved) return done("✨ Este Pokémon no tiene una evolución disponible en la cadena de evolución.");
        const info = await fetch(`${API}/pokemon/${evolved}/`).then(r=>r.json()).catch(()=>null);
        if (!info) return done("❌ No pude consultar su evolución. Inténtalo de nuevo.");
        target.id = info.id; target.name = info.name; target.stats = stats(info); target.types = info.types.map(t=>t.type.name); target.sprite = info.sprites.front_default;
        return done(`🌟 ¡Evolución! Tu Pokémon ahora es *${title(target.name)}* (#${target.id}).`, [rapido("🎒 Ver Pokébox",pre+"pokebox")]);
      }
      const up = levelUp(target);
      return done(`💖 ${title(target.nickname||target.name)} recibió cuidados.\nXP: ${target.xp}/${xpNeed(target)} · Nivel: ${levelOf(target)}${up ? "\n🎉 ¡Subió de nivel!" : ""}`, [rapido("🍓 Alimentar Pokémon",pre+"pokalimentar "+target.id),rapido("🏋️ Entrenar Pokémon",pre+"pokentrenar "+target.id)]);
    }
    if (["pokebatalla","duelopokemon"].includes(comando)) {
      const opponent = String(args[0]||"").replace(/[^0-9]/g,"");
      if (!opponent || opponent === sender.replace(/[^0-9]/g,"")) return done("⚔️ Uso: /pokebatalla @usuario. Menciona a otro entrenador.");
      const other = db.users[Object.keys(db.users).find(k=>k.replace(/[^0-9]/g,"")===opponent)];
      const rival = other?.pokemon?.box?.[0];
      const mine = p.box[0];
      if (!mine || !rival) return done("⚔️ Ambos entrenadores necesitan al menos un Pokémon en su Pokébox.");
      const power = x => (x.stats?.atk||1)*0.5+(x.stats?.def||1)*0.2+(x.stats?.hp||1)*0.1+(x.stats?.spd||1)*0.2+levelOf(x)*3;
      const win = power(mine)+rnd(30) >= power(rival)+rnd(30);
      p.battles = (p.battles||0)+1;
      const opponentId = Object.keys(db.users).find(k=>k.replace(/[^0-9]/g,"")===opponent);
      db.users[opponentId].pokemon.battles = (db.users[opponentId].pokemon.battles||0)+1;
      if(win) { mine.xp=(mine.xp||0)+30; levelUp(mine); }
      return done(`⚔️ *DUELO POKÉMON*\n${title(mine.name)} vs. ${title(rival.name)}\n\n${win ? "🏆 ¡Ganaste!" : "💫 ¡Tu rival ganó esta vez!"}\n${win ? "Tu Pokémon recibió 30 XP." : "¡Entrena y vuelve a intentarlo!"}`, [rapido("🏋️ Entrenar",pre+"pokentrenar "+mine.id),rapido("🎒 Pokébox",pre+"pokebox")]);
    }
    if (["poketrade","intercambiopokemon"].includes(comando)) {
      const [myName, ...want] = args.join(" ").split("/");
      const mine = getPokemon(p,myName);
      if (!mine || !want.join(" ").trim()) return done("🔁 Uso: /poketrade tu Pokémon / Pokémon que buscas.\nEl intercambio se registra como solicitud para el otro entrenador en una futura versión; por ahora no se transfieren Pokémon automáticamente.");
      return done("🔁 Solicitud anotada como idea: los intercambios entre usuarios requieren confirmación de ambas partes. No se ha transferido ningún Pokémon.");
    }
    if (comando === "poketienda" || comando === "pokeshop") {
      const item = String(args[0]||"").toLowerCase();
      const products = { ball:{price:BALL_COST,label:"Poké Ball",field:"balls",amount:5}, baya:{price:BERRY_COST,label:"Baya",field:"berries",amount:5}, incubadora:{price:12000,label:"Incubadora",field:"incubators",amount:1} };
      if (!item) return done(`🛒 *POKÉTIENDA*\n🔴 /poketienda ball — 5 Poké Balls · ${money(BALL_COST)}\n🍓 /poketienda baya — 5 bayas · ${money(BERRY_COST)}\n🥚 /poketienda incubadora — 1 incubadora · ¥12.000\n\nTu saldo: ${money(db.users[sender].coins)}`, [rapido("🔴 Comprar bolas",pre+"poketienda ball"),rapido("🍓 Comprar bayas",pre+"poketienda baya"),rapido("🥚 Incubadora",pre+"poketienda incubadora")]);
      const product = products[item];
      if (!product) return done("❌ Producto no válido. Usa /poketienda.");
      const cost = product.price;
      if ((db.users[sender].coins||0)<cost) return done("💸 No tienes suficientes coins.");
      db.users[sender].coins -= cost; p[product.field]=(p[product.field]||0)+product.amount; p.coinsSpent=(p.coinsSpent||0)+cost;
      return done(`✅ Compraste ${product.amount} ${product.label}. Saldo: ${money(db.users[sender].coins)}`);
    }
    if (["toppokemon","poketop","rankingpokemon"].includes(comando)) {
      const top = Object.entries(db.users).map(([id,u])=>({id,count:u.pokemon?.box?.length||0})).filter(x=>x.count).sort((a,b)=>b.count-a.count).slice(0,10);
      return done("🏆 *TOP ENTRENADORES*\n"+top.map((x,i)=>`${i+1}. ${x.id.split("@")[0]} — ${x.count} Pokémon`).join("\n"));
    }
    if (["topbatallas","rankingbatallas"].includes(comando)) {
      const top=Object.entries(db.users).map(([id,u])=>({id,n:u.pokemon?.battles||0})).filter(x=>x.n).sort((a,b)=>b.n-a.n).slice(0,10);
      return done("⚔️ *TOP BATALLAS*\n"+top.map((x,i)=>`${i+1}. ${x.id.split("@")[0]} — ${x.n} duelos`).join("\n"));
    }
  }
};
