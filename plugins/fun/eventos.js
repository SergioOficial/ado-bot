/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Eventos de temporada de Ado-Bot.
 */
import { enviarConBotones, rapido, lista } from "../../lib/botones.js";

const EVENTS = [
  { id:"nochebuena", name:"Nochebuena", date:"24 de diciembre", icon:"🎄", status:"especial", desc:"Regalo navideño, monedas y objeto sorpresa." },
  { id:"an nuevo", name:"Año Nuevo", date:"1 de enero", icon:"🎆", status:"espera", desc:"Cuenta atrás, fuegos artificiales y recompensa." },
  { id:"sanvalentin", name:"San Valentín", date:"14 de febrero", icon:"💗", status:"espera", desc:"Regalos entre amigos y colección de corazones." },
  { id:"pascua", name:"Pascua", date:"Pascua", icon:"🐰", status:"espera", desc:"Búsqueda de huevos y premios sorpresa." },
  { id:"verano", name:"Verano", date:"Junio-agosto", icon:"☀️", status:"espera", desc:"Misiones playeras y artículos de temporada." },
  { id:"halloween", name:"Halloween", date:"31 de octubre", icon:"🎃", status:"espera", desc:"Truco o trato, objetos exclusivos y misiones." },
  { id:"navidad", name:"Navidad", date:"25 de diciembre", icon:"🎅", status:"espera", desc:"Árbol comunitario, regalos y colección navideña." }
];
const prefix = (ctx) => String(ctx.PREFIX || ctx.config?.prefix?.[0] || ".");
const save = (db) => db.saveDatabase?.();
const isNochebuena = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Havana", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.month === "12" && values.day === "24";
};

export default {
  command:["eventos","evento","regalonochebuena","misregalos","coleccion","misiones"],
  execute: async (ctx) => {
    const { sender, comando, db } = ctx;
    db.users ||= {};
    const user = db.users[sender] ||= {};
    user.eventos ||= { claimed:{}, gifts:[], missions:{} };
    const state=user.eventos, pre=prefix(ctx), now=new Date();
    const nochebuenaActiva = isNochebuena(now) || (now.getMonth() === 11 && now.getDate() === 24) || (now.getUTCMonth() === 11 && now.getUTCDate() === 24);
    const send=async(text,buttons=[])=>{
      save(db);
      if(buttons.length&&ctx.sock?.sendMessage&&ctx.from) return enviarConBotones(ctx.sock,ctx.from,{texto:text,titulo:"Eventos · Ado-Bot",pie:"Celebraciones y recompensas",botones:buttons,cita:ctx.m});
      return ctx.enviartexto(text);
    };
    if(comando==="regalonochebuena"){
      const key=`nochebuena-${now.getFullYear()}`;
      if(!nochebuenaActiva) return send("🎄 El regalo de Nochebuena se abre el 24 de diciembre. ¡Vuelve ese día!");
      if(state.claimed[key]) return send("🎁 Ya abriste tu regalo de Nochebuena. ¡Disfruta tus recompensas!");
      const prize=Math.random();
      const reward=prize<.55?{coins:25000,label:"25.000 coins"}:prize<.85?{coins:50000,label:"50.000 coins"}:{coins:100000,label:"100.000 coins"};
      user.coins=(user.coins||0)+reward.coins;
      state.claimed[key]=Date.now(); state.gifts.push({event:key,reward:reward.label,at:Date.now()});
      return send(`🎄🎁 *¡FELIZ NOCHEBUENA!*

Has abierto tu regalo especial de Ado-Bot.

✨ Recompensa: *${reward.label}*
💰 Saldo: ¥${user.coins.toLocaleString()}

¡Gracias por celebrar con Ado-Bot! 💫`,[rapido("🎁 Mis regalos",pre+"misregalos"),rapido("📅 Ver eventos",pre+"eventos")]);
    }
    if(comando==="misregalos"){
      const gifts=state.gifts||[];
      return send("🎁 *MIS REGALOS*\n"+(gifts.length?gifts.map(g=>"• "+g.event+" — "+g.reward).join("\n"):"Todavía no has recibido regalos."),[rapido("📅 Eventos",pre+"eventos")]);
    }
    if(comando==="coleccion"){
      return send("🎀 *COLECCIÓN DE TEMPORADA*\n"+((state.gifts||[]).length?(state.gifts||[]).map(g=>"🎁 "+g.event+" · "+g.reward).join("\n"):"Aún no tienes objetos de eventos. Participa en las próximas celebraciones."),[rapido("🎁 Mis regalos",pre+"misregalos"),rapido("📅 Eventos",pre+"eventos")]);
    }
    if(comando==="misiones"){
      return send("✨ *MISIONES DE TEMPORADA*\n• Entra a /eventos para consultar celebraciones.\n• Reclama el regalo cuando el evento esté activo.\n• Guarda tus recompensas en /coleccion.\n\nLas misiones especiales se habilitarán al activar cada evento.",[rapido("📅 Eventos",pre+"eventos"),rapido("🎁 Mis regalos",pre+"misregalos")]);
    }
    const rows=EVENTS.map(e=>({title:e.icon+" "+e.name+" · "+(e.status==="especial"?"Disponible hoy":"En espera"),description:e.date+" — "+e.desc,id:pre+(e.id==="nochebuena"?"regalonochebuena":"misiones")}));
    return send("❀ *CALENDARIO DE EVENTOS ADO-BOT*\n\n🎄 Nochebuena: "+(nochebuenaActiva?"regalo especial disponible hoy":"regalo disponible el 24 de diciembre")+".\n🎆 Año Nuevo · 💗 San Valentín · 🐰 Pascua · ☀️ Verano · 🎃 Halloween · 🎅 Navidad\n\nUsa los botones para reclamar recompensas y consultar tus regalos. Los eventos futuros se anunciarán cuando se activen.",[rapido("🎁 Regalo de Nochebuena",pre+"regalonochebuena"),lista("📆 Próximos eventos",[{title:"Calendario",rows}]),rapido("🎀 Mi colección",pre+"coleccion")]);
  }
};
