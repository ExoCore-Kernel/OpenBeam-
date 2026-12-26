'use strict';
const {Engine}=require('./engine'),{View}=require('./view'),{controller}=require('./controller');
const {inflateSync,zipSync,strToU8}=require('fflate'),J=require('./import');
const $=id=>document.getElementById(id),say=(id,x)=>$(id).textContent=String(x);
const bytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
const presets=JSON.parse(new TextDecoder().decode(inflateSync(bytes(LAB_MODELS))));
const moduleW=new WebAssembly.Module(bytes(LAB_WASM));
const {readMap}=require('./map');const pad=require('./pad').course();let terrain=pad;let scene={},db,m,sim,run=false,dirty=true,code='',lua,csv=[],keys=new Set(),files=[],capture=null,replayTime=0;
const packed=m=>m?.rig?.mesh==='monster-v1';
const {CabAudio}=require('./sound'),{slide,labels}=require('./damage'),{controls,camera}=require('./route');
const sound=new CabAudio();let demo=null,headlights=false,lastFlags='',lastFaults=-1;
for(const name of ['keydown','pointerdown'])window.addEventListener(name,()=>sound.unlock(),{capture:true});
let inMenu=true,page='home',busy=false,started=false,paint=0,carDB=null,carFiles=[],maps=[pad,null],menuMsg='',wallRun=false;
const finishes=[0xc41729,0x1258d4,0xe6eaee,0xff7009],art=SHOWROOM;
const view=new View($('canvas'),()=>dirty=true);
function options(id,arr,key){const el=$(id);el.replaceChildren(...arr.map(([id,name])=>new Option(name,id)));if(key!==undefined)el.value=key}
function error(e){pause();if(inMenu){signal(e.message||e);return}$('alert').hidden=false;say('alert',e.message||e);console.error(e)}
function safe(f){return async(...args)=>{try{$('alert').hidden=true;await f(...args)}catch(e){error(e)}}}
function pause(on=false){if(!on)touch.reset();run=on;if(!run)sound.set(sim,false);say('run',run?'Ⅱ Pause':'▶ Run');dirty=true}
function save(name,data,type){
 const a=document.createElement('a');a.download=name;
 const url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
const pretty=k=>k.split('/').pop().replace(/\.pc$/i,'').replaceAll('_',' ');
$('mapin').onchange=safe(async e=>{
 const items=Array.from(e.target.files);e.target.value='';if(!items.length)return;
 pause();const t=await readMap(items);t.title=(items.find(f=>/\.zip$/i.test(f.name))?.name||t.name).replace(/\.(ter|zip)$/i,'').replaceAll('_',' ');
 installMap(t);if(!maps.includes(t))maps.push(t)
});
function mapSurface(t){
 if(!t.grid)return t.ocean?'Terrain and ocean':'Terrain only';
 const g=t.grid;
 if(!g.instances)return g.records?'Terrain only · No matching DAE shapes. Import the full level ZIP.':'Terrain only · No object placements found. Import the full level ZIP.';
 return g.instances+' shapes · '+(g.faces?'Static collision':'No shape collision')+(g.missed?' · '+g.missed+' skipped':'')
}
function installMap(t){
 terrain=t;
 options('spawn',t.spawns.map((v,i)=>[i,v.name]),0);$('spawn').classList.remove('hide');
 say('mapinfo',t.name+'  ·  '+t.n+'²  ·  '+t.step+' m spacing'+t.details+' · '+mapSurface(t)+(t.notes?' · '+t.notes+' scene records skipped.':''));
 view.reset();if(t.grid)Object.assign(view,require("./route").camera(0));if(capture)loadCar();else reset();
}
$('spawn').onchange=safe(()=>reset());
$('pad').onclick=safe(()=>{terrain=pad;$('spawn').classList.add('hide');say('mapinfo','Practice track · Straight for braking, right for jumps, left for slalom.');reset()});
$('flat').onclick=safe(()=>{terrain=null;$('spawn').classList.add('hide');say('mapinfo','Flat ground · choose a map ZIP or .ter');reset()});
function selectConfig(){
 const id=$('model').value,arr=db?J.configKeys(db,id):Object.keys(presets);
 let opts=arr.map(k=>[k,pretty(k)+'  ·  '+k.split('/').pop()]);
 if(db)opts.unshift(['','Factory slot defaults']);
 options('config',opts,db?J.defaultConfig(db,id):'rm_monster/Road_AWD.pc');loadCar()
}
function choose(next){
 const optionsList=next?Object.keys(next.models).map(id=>[id,next.info[next.models[id]]?.Name||id]):[['rm_monster','RM Monster Supercar · 5 presets']];
 if(!optionsList.length)throw Error(next?.notes.length?'Could not load the main vehicle. '+next.notes[0]:'Select the full vehicle ZIP. You can select common.zip alongside it for shared parts.');
 db=next;options('model',optionsList);selectConfig()
}
function loadCar(){
 pause();setChase(false);
 const config=$('config').value;
 const car=db?J.assemble(db,$('model').value,config,!$('strict').checked):presets[config];
 if(!car)throw Error('Select a configuration');
 if($('strict').checked&&(car.notes.length||car.missing.length||Object.keys(car.skipped).length))throw Error('Import warnings for '+config+' • '+car.notes.join(', ')+' '+JSON.stringify(car.skipped));
 const msg=[...car.notes,...car.missing.map(x=>'Missing '+x),...Object.entries(car.skipped).map(([k,n])=>n+' '+k)];
 m=car;capture=null;$('diff').value=0;$('inflation').value=-1;replayMode(false);
 $('wheels').replaceChildren(...m.wheels.map((w,i)=>{
   const b=document.createElement('button');b.className='wheel';b.title='Puncture '+w.name;b.append(document.createElement('b'),document.createElement('small'));
   b.onclick=()=>{sim.api.lab_puncture(i);tick(1)};return b
 }));
 options('shift',[[99,'Auto shift'],[-1,'Reverse'],[0,'Neutral'],...m.engine.gears.map((_,i)=>[i+1,'Gear '+(i+1)])]);
 say('title',($('model').selectedOptions[0].text.split(' ·')[0])+' / '+(config?pretty(config):'Default'));
 say('importState',m.active.length+' parts · '+m.engine.gears.length+' speeds · '+(m.wheels.filter(w=>w.record[10]).map(w=>w.name).join(' + ')||'No driven wheels')+(msg.length?'  •  '+msg.length+(msg.length===1?' warning':' warnings'):''));
 $('importState').classList.toggle('orange',!!msg.length);
 say('report',[m.config||m.model,'Gear ratios  '+m.engine.gears.join(' / '),'Reverse  '+m.engine.reverse,'Redline  '+m.engine.max+' rpm',...m.wheels.map(w=>w.name+'  '+(w.record[10]?'drive × '+w.record[10]:'free')+'  '+(w.record[7]/6894.757).toFixed(1)+' psi'),m.bars.length+' torsion bars, '+m.slides.length+' sliders',m.tris.length+' triangles',...msg,'','Powertrain',...m.devices.map(x=>x[1]+' ← '+x[2]),'','Selected parts',...m.active].join('\n'));
 view.fit(m.nodes);reset()
}
function reset(next={},go=false){
 wallRun=false;
 if(capture){replayTime=0;pause();replay();return}
 if(demo){demo=null;view.reset();setChase(false)}
 lastFaults=-1;lastFlags='';$('faults').replaceChildren();pause();$('alert').hidden=true;
 scene={hz:+$('hz').value,self:$('self').checked,...next};
 if(terrain){terrain.spawn(+$('spawn').value||0);scene.lift=(scene.lift||0)+terrain.lift;if(terrain.collider)scene.terrain=terrain.collider()}
 const tuned={...m,wheels:m.wheels.map(w=>{
   let r=w.record.slice();
   if(r[10]&&+$('diff').value)r[10]=+$('diff').value;
   if(+$('inflation').value>=0)r[7]=+$('inflation').value*6894.757;
   return {name:w.name,record:r}
 })};
 sim=new Engine(moduleW).load(tuned,scene);sim.lights=headlights;sim.paint=finishes[paint];if(terrain)terrain.update(sim,0,0);
 if((terrain?.ocean||terrain?.grid)&&!go&&m.wheels.length>0){sim.step(Math.round(sim.hz*.7),{park:1,brake:1});sim.sync()}
 csv=['seconds,x,y,z,vx,vy,vz,kmh,rpm,gear,broken,wall_contacts,self_contacts,ground_contacts,mass,lowest_z,steps,mesh_contacts,clutch_Nm,energy,throttle,steering,brake,handbrake,fault_mask,coolant_C,shock_mps,brake_demand,tyre0_kW,tyre1_kW,tyre2_kW,tyre3_kW,tyre0_N,tyre1_N,tyre2_N,tyre3_N'];
 releaseControls();lua=code?controller(code):null;
 say('nc',m.nodes.length+' nodes');say('bc',m.beams.length+' beams');say('weight',Math.round(sim.state[14])+' kg');
 pause(go);sync()
}
function sync(){
 let s=sim.sync();dirty=true;
 dashboard(s);
 metric(s[0],s[7],s[8],s[9],s[10]);
 for(let i=0;i<m.wheels.length;i++){
   const el=$('wheels').children[i],j=32+8*i;
   el.children[0].textContent=m.wheels[i].name+'  '+s[j+1].toFixed(1);
   el.children[1].textContent=Math.round(s[j+3])+' N  ·  '+Math.round(s[j+2])+' Nm';
   el.disabled=!!s[j+4]
 }
 say('contact',Math.round(s[18])+' Nm at clutch · '+(s[11]?'Wall contact':'Free drive')+(s[12]?' · Self-contact':''));
}
function setChase(on){
 view.driver=false;view.chase=on;view.headPitch=view.headYaw=0;
 $('hud').classList.remove('inside');$('cam').setAttribute('aria-pressed',String(on));dirty=true
}
function dashboard(s){
 const fail=s[20]|0;
 if(lastFaults!==fail){
   lastFaults=fail;
   $('motorStatus').textContent=fail&1?'Engine seized':fail&2?'Coolant leak':'Engine OK';
   $('motorStatus').classList.toggle('orange',!!(fail&3));
   Array.from($('failures').children).forEach((el,i)=>{el.disabled=!!(fail&(1<<i));el.hidden=!(sim.sensors&(1<<i))})
 }
 $('parts').hidden=!sim.sensors;
 $('temp').textContent=Math.round(s[21])+' °C';$('temp').classList.toggle('orange',s[21]>101);
 let faults=[];
 if(fail&1)faults.push(labels[0]);
 if(fail&2)faults.push(labels[1]);
 if(fail&4)faults.push(labels[2]);
 if((fail&24)===24)faults.push('Both door windows');else if(fail&24)faults.push(labels[fail&8?3:4]);
 for(let i=5;i<8;i++)if(fail&(1<<i))faults.push(labels[i]);
 if(fail&768)faults.push((fail&768)===768?'Both headlamps':labels[fail&256?8:9]);
 if(fail&3072)faults.push((fail&3072)===3072?'Both taillights':labels[fail&1024?10:11]);
 m.wheels.forEach((w,i)=>{if(s[36+i*8])faults.push(w.name+' flat')});
 if(!(fail&1)&&Math.max(...[0,1,2,3].map(i=>slide(s,i)))>.32)faults.push('Tyre slip');
 const key=faults.join('|');
 if(key!==lastFlags){
   lastFlags=key;
   $('faults').title=faults.join(' · ');
   const brief=faults.length>3?[...faults.slice(0,2),'+'+(faults.length-2)+' more']:faults;
   $('faults').replaceChildren(...brief.map(x=>{let el=document.createElement('span');el.textContent=x;el.className=x==='Tyre slip'?'slide':x==='Coolant leak'?'warn':'';return el}))
 }
}
function metric(t,v,r,g,d){
 const frac=Math.min(1,r/(m.engine?.max||7000));
 $('revbar').style.width=(100*frac)+'%';$('revbar').classList.toggle('red',frac>.88);
 say('cockpit',Math.round(v)+' km/h   ·   '+(g<0?'R':g||'N')+'   ·   '+Math.round(r)+' rpm');
 say('speed',v.toFixed(1));say('gear',g===-1?'R':g||'N');say('rpm',Math.round(r));say('damage',d);say('time',t.toFixed(2));$('damage').classList.toggle('orange',d>0)
}
function tick(n){
 if(demo){
   demo.time=Math.min(10.5,demo.time+n/sim.hz);const cam=camera(demo.time);
   const goal=Math.round(cam.t*sim.hz),size=Math.round(sim.hz/100);
   while(demo.steps<goal){
    const k=Math.min(size-demo.steps%size,goal-demo.steps);
    sim.step(k,controls(Math.floor(demo.steps/size)/100));demo.steps+=k;
   }
   Object.assign(view,cam);sync();
   let c=sim.inputs;
   csv.push([...sim.state.subarray(0,20),c.throttle,c.steering||0,0,c.park,...sim.state.subarray(20,32)].join(','));
   if(demo.time>=10.5){demo=null;pause()}
   return
 }
 
 const held=(a,b)=>+(keys.has(a)||keys.has(b)||touch.input.active(a));
 let c={throttle:held('KeyW','ArrowUp'),brake:held('KeyS','ArrowDown'),steering:held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),park:held('Space','Space'),gear:+$('shift').value};
 if(touch.input.steerId!==null)c.steering=touch.input.steering;
 if(lua)c=lua(n/sim.hz,sim,c);
 if(terrain)terrain.update(sim,sim.state[1],sim.state[2]);sim.step(n,c);sync();
 if(csv.length<100001)csv.push([...sim.state.subarray(0,20),c.throttle,c.steering,c.brake,c.park,...sim.state.subarray(20,32)].join(','));
}
function replayMode(live){
 if(live){demo=null;$('parts').hidden=true;$('faults').replaceChildren()}
 for(let id of ['lights','cinema','impact','drop','hz','self','diff','inflation','shift','sample','lua','clearLua','native'])$(id).disabled=live;
 $('scrub').hidden=!live;$('puncture').hidden=live;
}
function readCapture(x){
 if(x.format!=='DriveLabCapture1'||!Array.isArray(x.frames)||!x.frames.length)throw Error('Select a DriveLab capture JSON');
 const frames=x.frames,n=frames[0].p.length/3;
 if(n>5000||!n||!Number.isInteger(n)||!frames.every(f=>Number.isFinite(f.t)&&f.p.length===3*n&&f.p.every(Number.isFinite)))throw Error('Invalid frame data');
 const edges=Array.isArray(x.links)?x.links.filter(r=>r[0]>=0&&r[0]<n&&r[1]>=0&&r[1]<n):[];
 m={nodes:Array.from({length:n},(_,i)=>({wheel:-1,p:frames[0].p.slice(i*3,i*3+3)})),tris:[],wheels:[],beams:edges};
 capture=x;sim={pose:new Float32Array(6*n),broken:new Uint8Array(edges.length),state:new Float32Array(5)};
 view.fit(m.nodes);scene={};pause();replayMode(true);$('scrub').max=frames.at(-1).t;replayTime=0;
 csv=['seconds,kmh,rpm,gear,broken',...frames.map(f=>[f.t,+f.speed,+f.rpm,+f.gear,f.broken?.length||0].join(','))];
 $('wheels').replaceChildren();say('title','Capture / '+x.model);say('nc',n+' nodes');say('bc',edges.length+' beams');say('weight',frames.length+' samples');
 say('importState','Captured in BeamNG · read only');say('report',x.config);$('style').value=edges.length?'frame':'dots';replay()
}
function replay(){
 let f=capture.frames.findLast(q=>q.t<=replayTime)||capture.frames[0],lost=new Set(Array.isArray(f.broken)?f.broken:[]);
 for(let i=0;i<m.nodes.length;i++)sim.pose.set(f.p.slice(i*3,i*3+3),i*6);
 m.beams.forEach((e,i)=>sim.broken[i]=+lost.has(e[2]));
 sim.state.set([0,0,.42],1);metric(f.t,+f.speed||0,+f.rpm||0,+f.gear||0,lost.size);
 $('scrub').value=replayTime;dirty=true;
 if(replayTime>=+$('scrub').max)pause()
}
function show(){
 if(inMenu||!dirty||!sim)return;
 if(!capture)hud();
 dirty=false;
 say('flag',demo?'Skid test  /  Press a drive key to take over':(run?'Running':'Paused')+'   /   '+(capture?'Recorded in game':'Standalone · approximate'));
 view.draw(m,sim.pose,sim.broken,Array.from(sim.state.slice(1,4)),$('style').value,scene.wall,capture?null:terrain,sim)
}
async function importFiles(list,append){
 if(!list.length)return;
 if(!append&&list.length===1&&(/\.ter$/i.test(list[0].name)||(/\.zip$/i.test(list[0].name)&&(await J.entries(list[0])).some(e=>/\.ter$/i.test(e.name))))){await $('mapin').onchange({target:{files:list}});return}
 pause();$('alert').hidden=true;
 if(list.length===1&&/\.json$/i.test(list[0].name)&&list[0].name!=='info.json'){readCapture(JSON.parse(await list[0].text()));return}
 let next=append?[...files,...list]:list;
 say('importState','Reading vehicle files…');
 let d=await J.library(next);choose(d);files=next;carDB=d;carFiles=next;
}
for(let id of ['files','shared','lua']){
 $(id).onchange=safe(async e=>{
   let list=Array.from(e.target.files);e.target.value='';
   if(inMenu&&list.length)return intake(id,list);
   if(id==='lua'&&list.length){if(list[0].size>65536)throw Error('Lua limit is 64 KiB');setLua(await list[0].text(),list[0].name)}
   else await importFiles(list,id==='shared')
 })
}
function setLua(src,name){let f=src?controller(src):null;lua=f;code=src;say('luaState',src?'Lua · '+name:'Manual input · trusted scripts only')}
$('sample').onclick=safe(()=>{setLua(DRIVER,'30 km/h speed control');reset({},true)});
$('clearLua').onclick=()=>setLua('','');
$('model').onchange=safe(selectConfig);$('config').onchange=$('strict').onchange=safe(()=>{
  try{loadCar()}catch(e){if(m&&!capture){$('config').value=m.config;$('model').value=m.model;}throw e}
});
$('stock').onclick=safe(()=>{files=[];$('strict').checked=false;choose(null)});
$('snap').onclick=safe(()=>{
 pause();show();
 const image=document.createElement('canvas');image.width=1920;image.height=1080;
 if(view.scenic&&!view.disabled&&$('style').value==='shell'&&!capture&&m.base>2){
   image.getContext('2d').drawImage(view.scenic.draw(m,sim.pose,Array.from(sim.state.slice(1,4)),scene.wall,capture?null:terrain,view,1920,1080,sim),0,0)
 }else{image.width=view.c.width;image.height=view.c.height;image.getContext('2d').drawImage(view.c,0,0)}
 image.toBlob(blob=>{if(blob)save('OpenBeam-photo.png',blob,'image/png')});dirty=true
});
$('view').onclick=()=>{view.reset();setChase(false);dirty=true};
function driverCamera(){
 if(capture||view.disabled||m.base<3)return;
 const on=!view.driver;setChase(false);view.driver=on;
 if(on)$('style').value='shell';
 $('hud').classList.toggle('inside',on);drawer(false);dirty=true
}
function nextCamera(){
 if(view.driver)driverCamera();
 else if(view.chase&&!capture&&!view.disabled)driverCamera();
 else setChase(!view.chase)
}
$('cam').onclick=nextCamera;
$('style').onchange=()=>{if(view.driver&&$('style').value!=='shell')setChase(false);dirty=true};
const hours=[6,14,18,22],names=['Dawn','Day','Sunset','Night'];
function timeOfDay(hour){
 view.time=hour;
 $('timeSelect').value=String(hour);
 const name=names[hours.indexOf(hour)];
 say('hourLabel',name);say('touchTime',name);
 if((hour===22||hour===6)&&!headlights)$('lights').click();
 dirty=true
}
$('timeSelect').onchange=e=>timeOfDay(+e.target.value);
$('touchTime').onclick=$('timeCycle').onclick=()=>timeOfDay(hours[(hours.indexOf(view.time)+1)%hours.length]);
$('lampSwitch').onclick=()=>$('lights').click();
$('full').onclick=safe(async()=>document.fullscreenElement?document.exitFullscreen():(document.body.classList.contains('work')?$('viewport'):document.documentElement).requestFullscreen());
if(!document.fullscreenEnabled)$('full').hidden=true;
$('sound').onclick=()=>{sound.enabled=!sound.enabled;sound.unlock();$('sound').setAttribute('aria-pressed',String(sound.enabled));say('sound',sound.enabled?'Sound on':'Sound off');sound.set(sim,run&&!capture)};
$('lights').onclick=()=>{headlights=!headlights;sim.lights=headlights;$('lights').setAttribute('aria-pressed',String(headlights));dirty=true};
$('cinema').onclick=safe(()=>{
 setChase(false);if(terrain?.grid)$('spawn').value=0;
 if(terrain&&!terrain.grid&&!terrain.course){$('pad').click()}
 reset({speed:100,wall:66},true);setChase(false);demo={time:0,steps:0};tick(0);
});
$('failures').replaceChildren(...['Engine','Radiator','Windscreen','Left window','Right window','Rear window','Left quarter','Right quarter','Left headlamp','Right headlamp','Left taillight','Right taillight'].map((name,i)=>{
 const el=document.createElement('button');el.textContent=name;el.title='Break '+name.toLowerCase();
 el.onclick=safe(()=>{if(!capture&&sim.api){sim.api.lab_fail(1<<i);sync();pause(true)}});
 return el
}));

function bridgeSelection(){
 return packed(m)?{model:'supercar',pc:'config.pc'}:{model:m.folder,pc:m.config.split('/').pop()}
}
$('native').onclick=()=>{
 const {model,pc}=bridgeSelection();
 say('selected',model+' / '+(pc||'Default')+(packed(m)?' · Install the original Monster Supercar mod in BeamNG.drive. This spawns its own configuration. The five OpenBeam setups are local.':''));$('bridge').showModal()};
$('getBridge').onclick=()=>save('DriveLabBridge.zip',zipSync({'settings/driveLabSelection.json':strToU8(JSON.stringify(bridgeSelection())),'lua/ge/extensions/driveLab.lua':strToU8(GE),'lua/vehicle/extensions/driveLabVehicle.lua':strToU8(VL)}),'application/zip');
$('close').onclick=()=>$('bridge').close();
$('run').onclick=()=>{if(capture&&replayTime>=+$('scrub').max)replayTime=0;pause(!run)};
$('scrub').oninput=()=>{pause();replayTime=+$('scrub').value;replay()};
$('step').onclick=safe(()=>{pause();if(capture){replayTime=capture.frames.find(f=>f.t>replayTime)?.t??0;replay()}else tick(Math.round(sim.hz/100))});
$('reset').onclick=$('diff').onchange=$('inflation').onchange=$('hz').onchange=$('self').onchange=safe(()=>reset());
$('drop').onclick=safe(()=>reset({lift:2},true));$('impact').onclick=safe(()=>reset({speed:75,wall:8},true));
$('save').onclick=()=>save('OpenBeam.csv',csv.join('\r\n'),'text/csv');
const touch=require('./touch').install(()=>{demo=null;if(!capture)pause(true)});
function drawer(open){
 $('hud').classList.toggle('drawer',open);
 $('panelToggle').setAttribute('aria-expanded',String(open))
}
function releaseControls(){touch.reset();keys.clear();drawer(false)}
function touchLayout(){
 const mode=$('touchMode').value;
 const mobile=mode==='on'||mode==='auto'&&(navigator.maxTouchPoints>0||matchMedia('(any-pointer:coarse),(max-width:800px)').matches);
 document.documentElement.classList.toggle('mobile',mobile);
 $('touchGuide').hidden=!mobile;$('guide').hidden=mobile;
 releaseControls();dirty=true
}
$('touchMode').onchange=touchLayout;
$('panelToggle').onclick=()=>drawer(!$('hud').classList.contains('drawer'));
$('canvas').addEventListener('pointerdown',()=>drawer(false));
$('touchLights').onclick=()=>$('lights').click();
$('touchSound').onclick=()=>$('sound').click();
$('touchWall').onclick=()=>{drawer(false);$('wallTest').click()};
$('touchSlow').onclick=()=>$('slow').click();
$('direction').onclick=()=>{
 if(capture||!sim)return;
 if(Math.abs(sim.state[7])>3){
   say('direction','Stop');clearTimeout(window.gearNotice);
   window.gearNotice=setTimeout(()=>{window.gearNotice=0;dirty=true},850);return
 }
 $('shift').value=+$('shift').value===-1?'99':'-1';demo=null;dirty=true
};
touchLayout();
window.addEventListener('resize',touchLayout);
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseControls();pause()}});
window.addEventListener('pagehide',()=>{releaseControls();pause()});
window.onkeydown=e=>{
 if($('bridge').open||e.altKey||e.ctrlKey||e.metaKey)return;
 if(busy)return;
 if(e.code==='Escape'){e.preventDefault();if(!e.repeat)escapeMenu();return}
 if(inMenu){
  if(page==='home'&&e.code==='Enter'&&!e.repeat&&!e.target.closest('select,button,a')){e.preventDefault();$('start').click()}
  if(e.code==='KeyM'&&!e.repeat)$('audioBtn').click();
  return
 }
 if(!capture&&!e.repeat&&/^Digit[1-4]$/.test(e.code)){togglePanel(+e.code.slice(-1)-1,e.shiftKey);return}
 if(!capture&&!e.repeat&&e.code==='KeyV'){driverCamera();return}
 if(!e.repeat&&e.code==='KeyY'){$('timeCycle').click();return}
 if(!capture&&!e.repeat&&e.code==='KeyH'){$('allPanels').click();return}
 if(!capture&&!e.repeat&&e.code==='KeyT'){$('slow').click();return}
 const shortcut={KeyC:'cam',KeyM:'sound',KeyF:'full',KeyL:'lights'}[e.code];
 if(shortcut&&!e.repeat){$(shortcut).click();return}
 if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowRight','ArrowLeft','ArrowDown','Space'].includes(e.code)){
   if(e.target.tagName==='SELECT'&&e.code.startsWith('Arrow'))return;
   e.preventDefault();demo=null;keys.add(e.code);if(!capture&&!e.repeat)pause(true)
 }else if(!e.repeat&&e.code==='KeyP')$('run').click();else if(!e.repeat&&e.code==='KeyR')$(document.body.classList.contains('work')?'reset':'repair').click()
};
window.onkeyup=e=>keys.delete(e.code);window.onblur=()=>{releaseControls();pause()};
window.ondragover=e=>e.preventDefault();window.ondrop=safe(e=>{e.preventDefault();let a=Array.from(e.dataTransfer.files);return inMenu?intake('drop',a):importFiles(a,false)});
let prev=performance.now();
function loop(now){
 let dt=Math.min(.042,(now-prev)*.001)*Number($('rate').value);prev=now;
 try{if(!inMenu&&run&&dt>0){if(capture){replayTime+=dt;replay()}else tick(Math.max(1,Math.round(sim.hz*dt)))}
 sound.set(sim,run&&!capture);show()}catch(e){error(e)}
 requestAnimationFrame(loop)
}

// Full-screen driving shell. The workshop and lobby share one simulation.
const doc=document,all=q=>Array.from(doc.querySelectorAll(q));
doc.addEventListener('click',e=>{if(e.target.closest('#lobby button,#heads button'))sound.tap()},true);
const mapTitle=t=>t===pad?'Practice track':t?t.title||t.name:'Flat ground';
const vehicleName=()=>packed(m)?'RM Monster Supercar':$('model').selectedOptions[0].text;
const variantName=key=>{
 if(!key)return 'Factory defaults';
 let name=pretty(key).replace(/-/g,' ').replace(/\b\w/g,x=>x.toUpperCase());
 return name.replace(/ A$/,' · Automatic').replace(/ M$/,' · Manual')
};
function signal(msg){say('menuErr',msg);$('menuErr').hidden=!msg}
$('menuErr').onclick=()=>signal('');
function selected(){
 started=false;menuMsg='';$('style').value='shell';setChase(false);
}
function info(){
 const sporty=packed(m);
 const driven=m.wheels.filter(w=>w.record[10]),front=driven.some(w=>w.name.startsWith('F')),rear=driven.some(w=>w.name.startsWith('R'));
 $('lobby').classList.toggle('struct',!sporty);
 $('showroom').style.backgroundImage='url("'+(page==='home'||!sporty?art[4]:art[paint])+'")';
 say('traction',front&&rear?'AWD':rear?'RWD':front?'FWD':driven.length?driven.length+' driven':'None');
 say('gears',m.engine.gears.length);say('kg',$('weight').textContent);
 say('where',mapTitle(terrain));say('actionLabel',started?'Resume':'Freeroam');
 say('volumeLabel',sound.enabled?'Sound on':'Sound off');$('restart').hidden=!started;
 $('audioBtn').classList.toggle('off',!sound.enabled);$('audioBtn').setAttribute('aria-pressed',sound.enabled);
 say('readyText',menuMsg||(sporty?'': 'Structural view'));
 $('partsFile').hidden=!carDB;
 $('expand').hidden=!document.fullscreenEnabled;
 $('expand').firstChild.nodeValue=document.fullscreenElement?'Exit full screen ':'Full screen ';
 const models=carDB?Object.keys(carDB.models).map(id=>[id,(carDB.info[carDB.models[id]]?.Name||id)+' · Imported']):[];
 options('carSelect',[['@','RM Monster Supercar · Included'],...models],db?$('model').value:'@');
 options('specSelect',Array.from($('config').options,x=>[x.value,variantName(x.value)]),$('config').value);
 $('paintSet').hidden=!sporty;
 Array.from($('colours').children).forEach((el,i)=>el.setAttribute('aria-pressed',paint===i));
 say('carDetail',$('importState').textContent+(sporty?'':' · Structural view')+(m.engine.estimated?' · Estimated engine and gearbox. Add common.zip in Import for the selected parts.':db&&m.missing.length?' · '+m.missing.length+' missing parts. See Workshop.':''));
 $('tracks').replaceChildren(...maps.map((t,i)=>{
   const b=doc.createElement('button');b.className='rowChoice';b.dataset.course=i;b.setAttribute('aria-pressed',t===terrain);
   const name=doc.createElement('span'),detail=doc.createElement('small'),mark=doc.createElement('b');
   name.textContent=mapTitle(t);detail.textContent=t===pad?'Slalom, jumps and braking straight':t===null?'Open space for acceleration tests':mapSurface(t)+' · '+t.n+' × '+t.n+' · '+t.spawns.length+' start points';
   name.append(detail);mark.textContent=t===terrain?'✓':'›';b.append(name,mark);
   b.onclick=safe(()=>{if(terrain===t)return;if(i<2)$(i?'flat':'pad').click();else installMap(t);selected();info()});return b
 }));
 $('spawnRow').hidden=!terrain?.spawns;
 if(terrain?.spawns)options('whereSelect',terrain.spawns.map((x,i)=>[i,x.name]),$('spawn').value||0);
}
function openPage(next){
 if(busy)return;
 if(capture){choose(null);selected()}
 if(!inMenu){pause();releaseControls();inMenu=true;menuMsg=''}
 page=next;signal('');doc.body.className='menu';$('lobby').hidden=false;
 all('[data-page]').forEach(x=>x.hidden=x.id!==next);
 all('[data-tab]').forEach(x=>x.classList.toggle('on',x.dataset.tab===next));
 $('lobby').classList.toggle('sub',page!=='home');doc.querySelector('.menuMain').scrollTop=0;
 if(doc.activeElement)doc.activeElement.blur();info()
}
all('[data-tab]').forEach(b=>b.onclick=()=>openPage(b.dataset.tab));
$('audioBtn').onclick=()=>{$('sound').click();info()};
$('quality').onchange=()=>{view.limit=+$('quality').value;dirty=true};
if(document.documentElement.classList.contains('mobile')){$('quality').value='800';$('quality').onchange()}
for(let [label,key] of [['Throttle, brake and steer','W A S D'],['Handbrake','Space'],['Bonnet, left door, right door, boot','1 2 3 4'],['Open or close all','H'],['Release a latch for free swing','Shift + 1–4'],['Orbit and zoom','Right drag · Wheel'],['Cycle camera / driver seat','C · V'],['Change time of day','Y'],['Pause, reset and slow motion','P · R · T'],['Lights, audio and full screen','L · M · F'],['Main menu','Esc']]){
 const row=doc.createElement('div'),cap=doc.createElement('kbd');cap.textContent=key;row.append(label,cap);$('guide').append(row)
}
for(let [i,label] of ['Garnet','Cobalt','Porcelain','Tangerine'].entries()){
 const b=doc.createElement('button');b.title=label;b.setAttribute('aria-label',label);b.style.backgroundColor=['#c82032','#2261d1','#e5ebee','#ff7928'][i];
 b.onclick=()=>{paint=i;sim.paint=finishes[i];info();dirty=true};$('colours').append(b)
}
$('carSelect').onchange=safe(()=>{
 const id=$('carSelect').value;
 if(id==='@'){$('strict').checked=false;choose(null);files=[]}
 else{choose(carDB);files=carFiles;if($('model').value!==id){$('model').value=id;selectConfig()}}
 selected();info()
});
$('specSelect').onchange=safe(()=>{
 const old=$('config').value;
 try{$('config').value=$('specSelect').value;loadCar();selected();info()}
 catch(e){$('config').value=$('specSelect').value=old;throw e}
});
$('whereSelect').onchange=safe(()=>{$('spawn').value=$('whereSelect').value;reset();selected();info()});
function loadScreen(task,name,detail){
 busy=true;say('loadTask',task);say('loadName',name);say('loadDetail',detail);$('loader').hidden=false;signal('')
}
function finishLoad(){busy=false;$('loader').hidden=true}
const delay=t=>new Promise(r=>setTimeout(r,t));
const oldMap=$('mapin').onchange;
$('mapin').onchange=safe(e=>{
 if(!inMenu)return oldMap(e);
 let a=Array.from(e.target.files);e.target.value='';return intake('mapin',a)
});
$('carFile').onclick=()=>$('files').click();
$('mapFile').onclick=$('addMap').onclick=()=>$('mapin').click();
$('partsFile').onclick=()=>$('shared').click();
async function intake(target,list){
 if(busy||!list.length)return;
 const before=sim;let oldDb=db,oldId=$('model').value,oldConfig=$('config').value,oldMap=terrain,oldSpawn=$('spawn').value;
 loadScreen('Reading local files',list[0].name,'Checking the archive and assembling parts…');
 try{
  await delay(100);
  if(target==='drop'&&list.length===1&&(/\.ter$/i.test(list[0].name)||(/\.zip$/i.test(list[0].name)&&(await J.entries(list[0])).some(e=>/\.ter$/i.test(e.name)))))target='mapin';
  if(target==='mapin'){
    const t=await readMap(list);t.title=(list.find(f=>/\.zip$/i.test(f.name))?.name||t.name).replace(/\.(zip|ter)$/i,'').replaceAll('_',' ');
    installMap(t);maps.push(t);
  }else{
    const next=target==='shared'?[...carFiles,...list]:list;
    const fresh=await J.library(next);
    choose(fresh);carDB=fresh;files=carFiles=next;
  }
  selected();menuMsg=list[0].name+' loaded';finishLoad();openPage(target==='mapin'?'maps':'garage');
  if(target==='mapin'){
   $('tracks').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
   if(terrain.grid&&!terrain.grid.instances)signal(mapSurface(terrain))
  }
 }catch(e){
  finishLoad();
  if(before!==sim||oldDb!==db||oldMap!==terrain||m?.config!==oldConfig){
   terrain=oldMap;
   if(terrain?.spawns)options('spawn',terrain.spawns.map((v,i)=>[i,v.name]),oldSpawn);
   choose(oldDb);$('model').value=oldId;selectConfig();$('config').value=oldConfig;loadCar();started=false
  }
  info();signal(e.message||e)
 }
}
function enter(work=false){
 inMenu=false;$('lobby').hidden=true;doc.body.className=work?'work':'';started=true;dirty=true;
 doc.activeElement?.blur();prev=performance.now();keys.clear()
}
$('start').onclick=safe(async()=>{
 if(busy)return;
 if(started){enter();pause(true);return}
 loadScreen('Loading drive',mapTitle(terrain),vehicleName()+'   /   '+variantName($('config').value)+'   /   '+m.nodes.length+' nodes');
 try{
  await delay(130);
  reset();view.reset();setChase(false);
  Object.assign(view,terrain?.grid?.instances?{az:Math.PI+.09,el:.24,lift:.53,zoom:.87}:{az:1.14,el:.24,lift:.38,zoom:1.05});
  sim.step(Math.round(sim.hz*.34),{park:1,brake:1});sync();
  inMenu=false;show();inMenu=true;
  await delay(460);finishLoad();enter();pause(true)
 }catch(e){inMenu=true;finishLoad();throw e}
});
$('expand').onclick=()=>$('full').click();
doc.addEventListener('fullscreenchange',()=>{if(inMenu)info()});
$('notices').onclick=()=>save('OpenBeam-notices.txt',LEGAL,'text/plain');
function launchTest(id){
 if(busy)return;
 setChase(false);enter();$('rate').value='1';$(id).click()
}
$('watch').onclick=()=>launchTest('cinema');
$('testDrive').onclick=()=>launchTest('wallTest');
$('restart').onclick=()=>{started=false;$('start').click()};
$('workshop').onclick=()=>{if(!busy){enter(true);pause()}};
$('homeBtn').onclick=$('back').onclick=()=>openPage('home');
function escapeMenu(){
 if(!inMenu){openPage('home');return}
 if(page!=='home')openPage('home');else if(started)$('start').click()
}
$('repair').onclick=()=>{$('rate').value=1;reset({},true)};
$('look').onclick=nextCamera;
$('freeze').onclick=()=>$('run').click();
$('slow').onclick=()=>{$('rate').value=+$('rate').value===1?'.25':'1';dirty=true};
$('wallTest').onclick=safe(()=>{
 if(capture)return;
 const inside=view.driver;reset({speed:75,wall:8},true);wallRun=true;if(!inside)setChase(false);Object.assign(view,{az:1.82,el:.21,lift:.43,zoom:.99});
});
const switchers=all('[data-panel]');
function togglePanel(i,free=false){
 if(!sim?.panels||!(sim.panels&(1<<i)))return;
 const mode=sim.panelData[i+4];if(mode===3||mode===5)return;
 demo=null;sim.panel(i,free?2:mode===1||mode===4?0:1);pause(true)
}
switchers.forEach((el,i)=>el.onclick=e=>togglePanel(i,e.shiftKey));
function anyHeld(){return switchers.some((_,i)=>[1,4].includes(sim.panelData[i+4]))}
$('allPanels').onclick=()=>{
 if(!sim?.panels)return;
 const close=anyHeld();demo=null;
 switchers.forEach((_,i)=>{if(![3,5].includes(sim.panelData[i+4]))sim.panel(i,+!close)});pause(true)
};
$('swing').onclick=()=>{
 if(!sim?.panels)return;
 switchers.forEach((_,i)=>{if(sim.panelData[i+4]===1)sim.panel(i,2)});pause(true)
};
function hud(){
 const s=sim.state,pan=sim.panelData;
 const rate=+$('rate').value;
 say('driveName',wallRun?'Wall test':mapTitle(terrain));
 say('freeze',run?'Ⅱ':'▶');const next=view.driver?'Orbit':view.chase&&!view.disabled?'Driver':view.chase?'Orbit':'Chase';
 say('look',next);say('cam',next);
 $('look').title='Switch to '+next+' camera (C)';
 $('cam').setAttribute('aria-pressed',String(view.chase||view.driver));$('lampSwitch').setAttribute('aria-pressed',String(headlights));say('slow',rate+'×');
 $('slow').setAttribute('aria-pressed',rate!==1);
 say('velocity',Math.round(Math.abs(s[7])));say('driveGear',s[9]<0?'R':s[9]||'N');say('revNum',Math.round(s[8]));
 $('revFill').style.width=Math.min(100,s[8]*100/m.engine.max)+'%';
 doc.querySelector('.doorStrip').hidden=!sim.panels;
 if(sim.panels){
  switchers.forEach((b,i)=>{
    let mode=pan[i+4];b.hidden=mode<0;b.disabled=mode===3||mode===5;
    b.classList.toggle('loose',b.disabled);b.setAttribute('aria-pressed',mode>0&&mode!==2);
    b.querySelector('small').textContent=mode===5?'Detached':mode===0?'Latched':(mode===3?'Broken ':mode===4?'Free ':mode===2?'Closing ':'')+Math.round(Math.max(0,pan[i]))+'°'
  });
  say('allPanels',anyHeld()?'Close all':'Open all');
  $('swing').disabled=!switchers.some((_,i)=>pan[i+4]===1)
 }
 if(!window.gearNotice)say('direction',+$('shift').value===-1?'R':'D');
 $('touchLights').setAttribute('aria-pressed',headlights);
 $('touchSound').setAttribute('aria-pressed',sound.enabled);
 say('touchSlow',rate===1?'0.25×':'1×');
 const msg=run?'':document.documentElement.classList.contains('mobile')?'Paused · Tap ▶ to resume':'Paused   ·   P to resume';$('message').hidden=!msg;say('message',msg)
}
try{choose(null);openPage('home');requestAnimationFrame(loop)}catch(e){error(e)}
