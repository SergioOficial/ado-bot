/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
/**
 * Almacenamiento persistente del panel. Solo se escribe en el VPS (data/).
 * No guardar comprobantes ni credenciales en GitHub.
 */
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID, scrypt as scryptCallback, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
const scrypt=promisify(scryptCallback);
const FILE=path.resolve(process.cwd(),"data","panel-store.json");
let state=null, queue=Promise.resolve();
const blank=()=>({users:[],topups:[],ledger:[],activity:[]});
async function load(){
 if(state)return state;
 await mkdir(path.dirname(FILE),{recursive:true});
 try{state=JSON.parse(await readFile(FILE,"utf8"));}catch(e){if(e.code!=="ENOENT")throw e;state=blank();await persist();}
 for(const k of ["users","topups","ledger","activity"])if(!Array.isArray(state[k]))state[k]=[];
 return state;
}
async function persist(){
 const tmp=FILE+"."+randomUUID()+".tmp";
 await writeFile(tmp,JSON.stringify(state,null,2),{mode:0o600});
 await rename(tmp,FILE);
}
async function mutate(fn){
 const run=queue.then(async()=>{await load();const value=await fn(state);await persist();return value;});
 queue=run.catch(()=>{});return run;
}
export async function hashPassword(password){
 const salt=randomBytes(16).toString("hex");
 const key=await scrypt(String(password),salt,64);
 return salt+":"+Buffer.from(key).toString("hex");
}
export async function verifyPassword(password,encoded){
 const [salt,hex]=String(encoded||"").split(":");if(!salt||!hex)return false;
 const actual=Buffer.from(await scrypt(String(password),salt,64));
 const expected=Buffer.from(hex,"hex");
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
const publicUser=u=>({id:u.id,username:u.username,role:u.role,premium:u.role==="owner"||u.role==="staff"||u.premium===true,cupBalance:u.cupBalance||0,adoBalance:u.adoBalance||0,createdAt:u.createdAt});
export async function ensureOwner(username,password){
 await load();
 const old=state.users.find(u=>u.role==="owner");
 if(old){old.username=username;old.passwordHash=await hashPassword(password);await mutate(s=>{s.users[s.users.findIndex(x=>x.id===old.id)]=old;});return publicUser(old);}
 const u={id:randomUUID(),username,passwordHash:await hashPassword(password),role:"owner",premium:true,cupBalance:0,adoBalance:0,createdAt:new Date().toISOString()};
 await mutate(s=>s.users.push(u));return publicUser(u);
}
export async function registerUser(username,password){
 username=String(username||"").trim();
 if(!/^[\p{L}\p{N}_.-]{3,24}$/u.test(username))throw Object.assign(new Error("El usuario debe tener 3–24 caracteres (letras, números, punto, guion o _)."),{status:400});
 if(String(password||"").length<10)throw Object.assign(new Error("La contraseña debe tener al menos 10 caracteres."),{status:400});
 return mutate(async s=>{
  if(s.users.some(u=>u.username.toLowerCase()===username.toLowerCase()))throw Object.assign(new Error("Ese nombre de usuario ya está ocupado."),{status:409});
  const u={id:randomUUID(),username,passwordHash:await hashPassword(password),role:"user",premium:false,cupBalance:0,adoBalance:0,createdAt:new Date().toISOString()};
  s.users.push(u);return publicUser(u);
 });
}
export async function authenticate(username,password){
 await load();const u=state.users.find(x=>x.username.toLowerCase()===String(username||"").toLowerCase());
 return u&&await verifyPassword(password,u.passwordHash)?publicUser(u):null;
}
export async function getUser(id){await load();const u=state.users.find(x=>x.id===id);return u?publicUser(u):null;}
export async function requestTopup(userId,{amount,method,reference,proof}){
 const n=Number(amount);
 if(!Number.isSafeInteger(n)||n<1||n>10000000)throw Object.assign(new Error("Importe CUP inválido."),{status:400});
 const methods=["Transfermóvil","EnZona","PayPal","Zelle","Transferencia internacional","Binance Pay","Otro"];
 if(!methods.includes(method))throw Object.assign(new Error("Método de pago no válido."),{status:400});
 if(typeof proof!=="string"||proof.trim().length<8||proof.length>1500)throw Object.assign(new Error("Añade un enlace o referencia del comprobante (8–1500 caracteres)."),{status:400});
 return mutate(s=>{const t={id:randomUUID(),userId,amount:n,method,reference:String(reference||"").slice(0,120),proof:proof.trim(),status:"pending",createdAt:new Date().toISOString()};s.topups.push(t);return t;});
}
export async function listTopups(userId,all=false){await load();return state.topups.filter(t=>all||t.userId===userId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(t=>({...t,proof:t.proof}));}
export async function decideTopup(actorId,id,decision,note=""){
 return mutate(s=>{
  const actor=s.users.find(u=>u.id===actorId);const t=s.topups.find(x=>x.id===id);
  if(!actor||!["owner","staff"].includes(actor.role))throw Object.assign(new Error("Sin permisos."),{status:403});
  if(!t||t.status!=="pending")throw Object.assign(new Error("La recarga no existe o ya fue revisada."),{status:409});
  const user=s.users.find(u=>u.id===t.userId);if(!user)throw Object.assign(new Error("Cuenta no encontrada."),{status:404});
  t.status=decision;t.reviewedAt=new Date().toISOString();t.reviewedBy=actorId;t.note=String(note).slice(0,300);
  if(decision==="approved"){user.cupBalance=(user.cupBalance||0)+t.amount;s.ledger.push({id:randomUUID(),userId:user.id,type:"topup",currency:"CUP",amount:t.amount,topupId:t.id,createdAt:t.reviewedAt});}
  return t;
 });
}
export async function staffList(){await load();return state.users.filter(u=>u.role==="staff").map(publicUser);}
export async function setStaff(username,enabled){
 return mutate(s=>{
  const u=s.users.find(x=>x.username.toLowerCase()===String(username||"").trim().toLowerCase());
  if(!u||u.role==="owner")throw Object.assign(new Error("Usuario no encontrado o no modificable."),{status:404});
  u.role=enabled?"staff":"user";u.premium=!!enabled;return publicUser(u);
 });
}
export async function listUsers(){await load();return state.users.map(publicUser);}
export async function getLedger(userId){await load();return state.ledger.filter(x=>x.userId===userId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
export async function adjustBalance(actorId,userId,currency,amount,reason){
 return mutate(s=>{
  const actor=s.users.find(u=>u.id===actorId);const user=s.users.find(u=>u.id===userId);
  if(actor?.role!=="owner")throw Object.assign(new Error("Solo el propietario puede ajustar saldos."),{status:403});
  if(!user||!["CUP","ADO"].includes(currency)||!Number.isSafeInteger(amount)||amount===0||Math.abs(amount)>10000000)throw Object.assign(new Error("Ajuste inválido."),{status:400});
  const key=currency==="CUP"?"cupBalance":"adoBalance";if((user[key]||0)+amount<0)throw Object.assign(new Error("El saldo no puede quedar negativo."),{status:400});
  user[key]=(user[key]||0)+amount;
  const entry={id:randomUUID(),userId,type:"adjustment",currency,amount,reason:String(reason||"Ajuste administrativo").slice(0,300),createdAt:new Date().toISOString(),actorId};s.ledger.push(entry);return entry;
 });
}
