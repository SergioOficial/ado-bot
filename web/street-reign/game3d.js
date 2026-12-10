/**
 * SPDX-License-Identifier: AGPL-3.0-only
 * Licencia del repositorio: ver LICENSE y NOTICE en la raíz.
 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

(() => {
  'use strict';
  const shell=document.getElementById('gameShell');
  const canvas=document.getElementById('game');
  const cashEl=document.getElementById('cash'), heatEl=document.getElementById('heat');
  const missionTitle=document.getElementById('missionTitle'), missionText=document.getElementById('missionText');
  const toastEl=document.getElementById('toast'), vehicleTag=document.getElementById('vehicleTag');
  const scene=new THREE.Scene(); scene.background=new THREE.Color(0x9bbdca); scene.fog=new THREE.Fog(0x9bbdca,150,680);
  const camera=new THREE.PerspectiveCamera(62,1,.1,1000);
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6)); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=true;
  renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
  const hemi=new THREE.HemisphereLight(0xd9efff,0x4b554b,2.1); scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xffedcf,2.6); sun.position.set(-100,180,90); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-0.00018;sun.shadow.normalBias=0.025; sun.shadow.camera.left=-180;sun.shadow.camera.right=180;sun.shadow.camera.top=180;sun.shadow.camera.bottom=-180;scene.add(sun);
  const mat=(color,roughness=.86)=>new THREE.MeshStandardMaterial({color,roughness});
  const mats={grass:mat(0x647c59),road:mat(0x30383c),side:mat(0xa8a18d),line:mat(0xd9c99b),glass:mat(0x283f4a,.22),black:mat(0x101417,.92),white:mat(0xe5e2d8),green:mat(0xb9ec37),skin:mat(0xb9825f),shirt:mat(0x202a37),roof:mat(0x66747a)};
  // Small procedural surface maps add visual detail without downloading heavy assets.
  function noiseTexture(base, speckle, repeatX, repeatY, count=18000){
    const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');
    ctx.fillStyle=base;ctx.fillRect(0,0,256,256);
    for(let i=0;i<count;i++){const v=Math.floor(Math.random()*90)+35;ctx.fillStyle=`rgba(${v},${v},${v},${Math.random()*.16})`;ctx.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*2,1+Math.random()*2);}
    const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeatX,repeatY);t.colorSpace=THREE.SRGBColorSpace;return t;
  }
  mats.road.map=noiseTexture('#30363a',true,90,90);mats.road.roughness=.98;
  mats.grass.map=noiseTexture('#647c59',true,120,120);mats.grass.roughness=1;
  mats.side.map=noiseTexture('#a8a18d',true,65,65);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(1800,1800),mats.grass);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  const WORLD=1500, ROAD=30, BLOCK=150, STEP=BLOCK+ROAD;
  const box=(w,h,d,material,x,y,z,parent=scene)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
  // Street grid with raised sidewalks, lane markings and intersections.
  for(let p=-WORLD/2;p<=WORLD/2;p+=STEP){
    box(ROAD,.12,WORLD,mats.road,p,.06,0);
    box(WORLD,.12,ROAD,mats.road,0,.061,p);
    for(let q=-WORLD/2;q<WORLD/2;q+=24){
      box(1,.025,9,mats.line,p,.13,q);
      box(9,.025,1,mats.line,q,.13,p);
    }
    box(ROAD+5,.18,WORLD,mats.side,p,.16,0);
    box(WORLD,.18,ROAD+5,mats.side,0,.16,p);
    box(ROAD,.2,WORLD,mats.road,p,.23,0);
    box(WORLD,.2,ROAD,mats.road,0,.23,p);
  }
  const buildings=[];
  const palettes=[0x9b9b8c,0x8a9697,0xb0a28e,0x687c83,0xaaa49a,0x777f78,0xb2b5ae,0x8b796d];
  for(let gx=-4;gx<=4;gx++)for(let gz=-4;gz<=4;gz++){
    const cx=gx*STEP,cz=gz*STEP;
    const w=92+((gx*13+gz*7+50)%35),d=90+((gx*9+gz*17+80)%34),h=18+((Math.abs(gx*31+gz*19)+3)%6)*7;
    const x=cx+((gx+gz)%2)*12,z=cz+((gx-gz)%2)*10;
    const group=new THREE.Group();group.position.set(x,0,z);scene.add(group);
    const color=palettes[Math.abs(gx*3+gz*5)%palettes.length];
    box(w,h,d,mat(color),0,h/2+.25,0,group);
    box(w+2,1,d+2,mats.roof,0,h+.8,0,group);
    // Roof structures and facade windows.
    box(w*.28,3,d*.24,mat(0x59656a),-w*.2,h+2,0,group);
    const winmat=mat(0x36515b,.32);
    for(let xx=-w/2+9;xx<w/2-5;xx+=13)for(let yy=5;yy<h-3;yy+=8){
      box(5,3,.35,winmat,xx,yy,d/2+.2,group);
      box(5,3,.35,winmat,xx,yy,-d/2-.2,group);
      box(.35,3,5,winmat,w/2+.2,yy,xx,group);
    }
    buildings.push({x,z,w,d});
  }
  // Street lamps and palm-like trees around selected blocks.
  const poleMat=mat(0x30383b),leafMat=mat(0x315d3d);
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    if((i+j)%2!==0)continue;
    const x=i*STEP+ROAD/2+10,z=j*STEP+ROAD/2+10;
    box(.65,8,.65,poleMat,x,4,z);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(1.1,8,6),mat(0xffe5a2));lamp.position.set(x,8.3,z);scene.add(lamp);
    if((i*7+j*3)%3===0){
      const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.7,.9,8,7),mat(0x76553a));trunk.position.set(x+8,4,z+9);scene.add(trunk);
      for(let k=0;k<5;k++){const leaf=new THREE.Mesh(new THREE.ConeGeometry(2.2,10,5),leafMat);leaf.position.set(x+8+Math.cos(k*1.25)*3,9,z+9+Math.sin(k*1.25)*3);leaf.rotation.z=Math.PI/2.5;scene.add(leaf);}
    }
  }
  // Player character assembled from 3D primitives.
  const player=new THREE.Group();scene.add(player);
  const body=new THREE.Group();player.add(body);
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(1.05,2.2,4,8),mats.shirt);torso.position.y=3.1;torso.castShadow=true;body.add(torso);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.82,12,10),mats.skin);head.position.y=5.25;head.castShadow=true;body.add(head);
  const legs=[];
  for(const side of [-1,1]){const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.42,1.5,3,7),mat(0x242a30));leg.position.set(side*.52,1.15,0);body.add(leg);legs.push(leg);}
  player.position.set(-110,0,-105);
  // Three detailed drivable cars.
  function makeCar(color,x,z,rotation=0){
    const g=new THREE.Group();scene.add(g);g.position.set(x,0,z);g.rotation.y=rotation;
    const paint=new THREE.MeshStandardMaterial({color,metalness:.62,roughness:.27});
    const trim=mat(0x171d20,.62), glass=new THREE.MeshStandardMaterial({color:0x182d39,metalness:.35,roughness:.16});
    const chrome=new THREE.MeshStandardMaterial({color:0xb8c2c4,metalness:.85,roughness:.2});
    const lamp=new THREE.MeshStandardMaterial({color:0xffe8b5,emissive:0x9a6b28,emissiveIntensity:.35});
    const redLamp=new THREE.MeshStandardMaterial({color:0xb51f20,emissive:0x5b0909,emissiveIntensity:.3});
    // Lower frame, sculpted body, hood and rear deck.
    box(7.9,1.05,15.2,trim,0,1.45,0,g);
    box(8.5,1.45,14.5,paint,0,2.05,0,g);
    box(8.1,.48,4.1,paint,0,2.9,5.0,g);
    box(8.1,.48,3.2,paint,0,2.9,-5.25,g);
    // Cabin with windshield, rear glass and side windows.
    box(6.5,2.15,6.3,glass,0,4.05,-.25,g);
    box(6.8,.35,6.5,paint,0,5.12,-.25,g);
    const pillar=mat(0x11191e,.35);
    for(const sx of [-1,1]){
      box(.22,2.15,.22,pillar,sx*3.28,4.05,2.65,g);
      box(.22,2.15,.22,pillar,sx*3.28,4.05,-3.1,g);
      box(.18,.18,5.4,paint,sx*3.32,5.05,-.2,g);
      box(.28,.55,.45,paint,sx*4.25,3.15,.1,g); // mirrors
      box(.22,.7,1.2,glass,sx*4.29,3.15,.1,g);
    }
    // Front and rear bumpers, grille and lamps.
    box(7.9,.45,.55,trim,0,1.55,7.35,g);box(7.9,.45,.55,trim,0,1.55,-7.35,g);
    box(2.8,.55,.16,trim,0,2.0,7.34,g);
    box(1.7,.36,.18,chrome,0,2.0,7.45,g);
    for(const sx of [-1,1]){
      box(1.55,.5,.2,lamp,sx*2.65,2.35,7.34,g);
      box(1.45,.48,.2,redLamp,sx*2.65,2.35,-7.34,g);
      box(.5,.14,.18,chrome,sx*3.55,1.95,7.3,g);
    }
    // Four rubber tyres with metallic rims and central hubs.
    for(const sx of [-1,1])for(const sz of [-1,1]){
      const wheel=new THREE.Group();wheel.position.set(sx*4.12,1.25,sz*4.8);g.add(wheel);
      const tyre=new THREE.Mesh(new THREE.CylinderGeometry(1.18,1.18,.72,20),trim);tyre.rotation.z=Math.PI/2;tyre.castShadow=true;wheel.add(tyre);
      const rim=new THREE.Mesh(new THREE.CylinderGeometry(.68,.68,.76,16),chrome);rim.rotation.z=Math.PI/2;wheel.add(rim);
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.25,.25,.79,12),trim);hub.rotation.z=Math.PI/2;wheel.add(hub);
      for(let k=0;k<5;k++){const spoke=box(.1,.12,.58,chrome,sx*.0,0,0,wheel);spoke.rotation.y=k*Math.PI/5;spoke.rotation.x=Math.PI/2;}
    }
    // Subtle underbody shadow and glass highlights.
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(10,18),new THREE.MeshBasicMaterial({color:0x05090b,transparent:true,opacity:.3,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.08;g.add(shadow);
    return {mesh:g,speed:0,name:['RAPTOR','VORTEX','SULTAN'][cars.length]||'COUPE'};
  }
  const cars=[];cars.push(makeCar(0xb74335,-72,-105));cars.push(makeCar(0xd6a833,170,65,Math.PI/2));cars.push(makeCar(0x398ca5,-230,260,Math.PI));
  // Jobs with animated floating rings.
  const jobs=[{x:115,z:-105,title:'FIRST CONTACT',desc:'Reach the green marker.',reward:500},{x:245,z:215,title:'CITY COURIER',desc:'Pick up the package.',reward:900},{x:-260,z:420,title:'NIGHT SHIFT',desc:'Meet your contact.',reward:1400}];
  const markers=jobs.map(j=>{const g=new THREE.Group();g.position.set(j.x,0,j.z);scene.add(g);const ring=new THREE.Mesh(new THREE.TorusGeometry(5,.55,8,28),mats.green);ring.rotation.x=Math.PI/2;ring.position.y=1;g.add(ring);const beam=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,15,8),new THREE.MeshBasicMaterial({color:0xc8ff38,transparent:true,opacity:.38}));beam.position.y=8;g.add(beam);return g;});
  let current=0,cash=2500,paused=false,running=false,driving=null,last=0,toastTimer=0,walkPhase=0;
  const keys={},joy={x:0,y:0,active:false};
  function toast(s){toastEl.textContent=s;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),1900);}
  function setJob(){const j=jobs[current];missionTitle.textContent=j?j.title:'CITY LEGEND';missionText.textContent=j?j.desc:'All jobs completed. Explore freely.';}
  function nearBuilding(x,z){return buildings.some(b=>Math.abs(x-b.x)<b.w/2+3&&Math.abs(z-b.z)<b.d/2+3);}
  function nearestJob(){return jobs[current];}
  function action(){
    if(driving){driving=null;vehicleTag.textContent='ON FOOT';toast('YOU LEFT THE VEHICLE');return;}
    const near=cars.map(c=>({c,d:Math.hypot(c.mesh.position.x-player.position.x,c.mesh.position.z-player.position.z)})).sort((a,b)=>a.d-b.d)[0];
    if(near&&near.d<17){driving=near.c;player.visible=false;vehicleTag.textContent='DRIVING · '+driving.name;toast('VEHICLE ACQUIRED');return;}
    toast('GET CLOSER TO A VEHICLE');
  }
  function resize(){const r=shell.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}
  addEventListener('resize',resize);resize();
  function move(dt){
    if(paused)return;
    let x=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+joy.x;
    let z=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0)+joy.y;
    const len=Math.hypot(x,z);if(len>1){x/=len;z/=len;}
    const speed=driving?100:(running?36:22);
    if(len>.05){
      const angle=Math.atan2(x,z);
      if(driving){
        driving.mesh.rotation.y=angle;
        const nx=driving.mesh.position.x+x*speed*dt,nz=driving.mesh.position.z+z*speed*dt;
        if(!nearBuilding(nx,nz)){driving.mesh.position.x=nx;driving.mesh.position.z=nz;player.position.set(nx,0,nz);}
      }else{
        player.rotation.y=angle;
        const nx=player.position.x+x*speed*dt,nz=player.position.z+z*speed*dt;
        if(!nearBuilding(nx,nz)){player.position.x=nx;player.position.z=nz;}
        walkPhase+=dt*12;legs[0].rotation.x=Math.sin(walkPhase)*.55*len;legs[1].rotation.x=-Math.sin(walkPhase)*.55*len;
      }
    }else{legs.forEach(l=>l.rotation.x*=.8);}
    if(driving){player.position.copy(driving.mesh.position);}
    const target=driving?driving.mesh.position:player.position;
    const behind=new THREE.Vector3(Math.sin((driving?driving.mesh.rotation.y:player.rotation.y))*27,18,Math.cos((driving?driving.mesh.rotation.y:player.rotation.y))*27);
    const desired=new THREE.Vector3(target.x-behind.x,target.y+behind.y,target.z-behind.z);
    camera.position.lerp(desired,1-Math.pow(.001,dt));camera.lookAt(target.x,target.y+4,target.z);
    const j=nearestJob();if(j&&Math.hypot(target.x-j.x,target.z-j.z)<13){cash+=j.reward;cashEl.textContent='$ '+cash.toLocaleString();toast('JOB COMPLETE  +$'+j.reward);markers[current].visible=false;current++;setJob();}
  }
  function drawMini(){
    const mini=document.getElementById('minimap');if(!mini)return;const c=mini.getContext('2d'),w=mini.width,h=mini.height;
    c.fillStyle='#172329';c.fillRect(0,0,w,h);const target=driving?driving.mesh.position:player.position;
    const scale=.24,ox=w/2-target.x*scale,oy=h/2-target.z*scale;
    c.save();c.translate(ox,oy);c.scale(scale,scale);
    c.fillStyle='#586267';for(let p=-WORLD/2;p<WORLD/2;p+=STEP){c.fillRect(p-ROAD/2,-WORLD/2,ROAD,WORLD);c.fillRect(-WORLD/2,p-ROAD/2,WORLD,ROAD);}
    c.fillStyle='#a4a99d';buildings.forEach(b=>c.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d));
    c.fillStyle='#c8ff38';jobs.slice(current).forEach(j=>{c.beginPath();c.arc(j.x,j.z,5,0,Math.PI*2);c.fill();});
    c.restore();c.fillStyle='#fff';c.beginPath();c.arc(w/2,h/2,4,0,Math.PI*2);c.fill();c.strokeStyle='#c8ff38';c.lineWidth=2;c.stroke();
  }
  function animate(t){requestAnimationFrame(animate);const dt=Math.min((t-last)/1000||0,.04);last=t;markers.forEach((m,i)=>{if(m.visible){m.rotation.y+=dt*.8;m.position.y=1+Math.sin(t*.002+i)*.7;}});move(dt);drawMini();renderer.render(scene,camera);}
  addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='KeyE'&&!e.repeat)action();if(e.code==='ShiftLeft'||e.code==='ShiftRight')running=true;if(e.code==='Escape')togglePause();});
  addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='ShiftLeft'||e.code==='ShiftRight')running=false;});
  const stick=document.getElementById('stick'),nub=document.getElementById('nub');
  function stickMove(e){const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),max=37,l=Math.hypot(dx,dy);const a=l>max?max/l:1;joy.x=dx*a/max;joy.y=dy*a/max;nub.style.transform='translate('+dx*a+'px,'+dy*a+'px)';}
  stick.addEventListener('pointerdown',e=>{joy.active=true;stick.setPointerCapture(e.pointerId);stickMove(e);});
  stick.addEventListener('pointermove',e=>{if(joy.active)stickMove(e);});
  function reset(){joy.active=false;joy.x=joy.y=0;nub.style.transform='translate(0,0)';}
  stick.addEventListener('pointerup',reset);stick.addEventListener('pointercancel',reset);
  document.getElementById('actionBtn').addEventListener('pointerdown',e=>{e.preventDefault();action();});
  const runBtn=document.getElementById('runBtn');runBtn.addEventListener('pointerdown',()=>running=true);['pointerup','pointercancel','pointerleave'].forEach(ev=>runBtn.addEventListener(ev,()=>running=false));
  function togglePause(){paused=!paused;document.getElementById('pauseModal').classList.toggle('open',paused);}
  document.getElementById('pauseBtn').onclick=togglePause;document.getElementById('resumeBtn').onclick=togglePause;document.getElementById('restartBtn').onclick=()=>location.reload();
  setJob();setTimeout(()=>{const s=document.getElementById('splash');if(s){s.style.opacity=0;setTimeout(()=>s.remove(),550);}},850);
  requestAnimationFrame(animate);
})();