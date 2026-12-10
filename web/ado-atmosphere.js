/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
(()=>{if(window.__ADO_ATMOSPHERE__)return;window.__ADO_ATMOSPHERE__=true;
const css=`
:root{color-scheme:dark;--ado-violet:#b58aff;--ado-pink:#f0a0e8;--ado-line:#49345f}
html,body{background-color:#100b1b!important}
body{background-image:radial-gradient(ellipse at 78% -8%,#7042a355,transparent 38%),radial-gradient(ellipse at 5% 82%,#7d315044,transparent 34%),linear-gradient(145deg,#100b1b,#17102a 58%,#0c1423)!important}
body:before,body:after{content:"🌹";position:fixed;z-index:9990;pointer-events:none;opacity:.13;filter:drop-shadow(0 0 12px #e879f9);font-size:clamp(28px,5vw,54px);animation:adoRoseFloat 9s ease-in-out infinite}
body:before{left:13px;top:22vh}body:after{right:15px;bottom:12vh;animation-delay:-4s}
@keyframes adoRoseFloat{50%{transform:translateY(-12px) rotate(9deg)}}
#ado-music-toggle{position:fixed;z-index:10000;right:16px;bottom:max(16px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:8px;padding:11px 15px;border:1px solid #c49aff77;border-radius:999px;background:linear-gradient(120deg,#38244fef,#24172eef);color:#f9eaff;font:700 12px system-ui;box-shadow:0 8px 28px #0008;backdrop-filter:blur(12px);cursor:pointer}
#ado-music-toggle[aria-pressed="true"]{border-color:#f0a0e8;background:linear-gradient(120deg,#603c70,#372346)}
body:has(#authView) #ado-music-toggle{bottom:18px}
@media(prefers-reduced-motion:reduce){body:before,body:after{animation:none}}
`;
const style=document.createElement("style");style.id="ado-global-atmosphere";style.textContent=css;document.head.appendChild(style);
const gamePaths=new Set(["/snake","/ajedrez","/tetris","/geometry","/memoria","/papel","/generala","/cerito","/juegos/snake.html","/juegos/ajedrez2.html","/juegos/tetris.html","/juegos/geo.html","/juegos/memoria.html","/juegos/papel.html","/juegos/generala.html","/juegos/Cerito.html"]);
if(!gamePaths.has(window.location.pathname))return;
const button=document.createElement("button");button.id="ado-music-toggle";button.type="button";button.setAttribute("aria-pressed","false");button.textContent="♫ Música Ado: apagada";button.setAttribute("aria-label","Activar o desactivar música ambiental");document.body.appendChild(button);
let ctx=null,master=null,nodes=[];
function start(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;ctx=ctx||new AC();if(ctx.state==="suspended")ctx.resume();master=ctx.createGain();master.gain.setValueAtTime(0,ctx.currentTime);master.gain.linearRampToValueAtTime(.035,ctx.currentTime+1.8);master.connect(ctx.destination);
const notes=[130.81,164.81,196,246.94];notes.forEach((hz,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=i===3?"sine":"triangle";osc.frequency.value=hz;gain.gain.value=i===0?.38:.16;osc.connect(gain);gain.connect(master);osc.start();nodes.push(osc,gain)});return true}
function stop(){if(!ctx||!master)return;const m=master;m.gain.cancelScheduledValues(ctx.currentTime);m.gain.setTargetAtTime(0,ctx.currentTime,.18);const old=nodes.slice();nodes=[];setTimeout(()=>old.forEach(n=>{try{n.stop?.();n.disconnect()}catch{}}),900);master=null}
button.addEventListener("click",()=>{const on=button.getAttribute("aria-pressed")!=="true";if(on){if(!start()){button.textContent="♫ Audio no disponible";return}button.setAttribute("aria-pressed","true");button.textContent="♫ Música Ado: encendida"}else{stop();button.setAttribute("aria-pressed","false");button.textContent="♫ Música Ado: apagada"}});
})();