// SPDX-License-Identifier: GPL-3.0-only
// RM Monster Supercar by Régis Meyssonnier. OpenBeam adaptation, 2026-12-24.
// Convert the mod as data only. No mod scripts or base game files are loaded.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const {unzipSync,zipSync,strToU8}=require('fflate'),J=require('../../import');
const source=unzipSync(fs.readFileSync(path.join(__dirname,'source.zip')),{filter:x=>/\.(jbeam|pc)$|^info.json$/.test(x.name)});
const files=Object.entries(source).map(([file,data])=>new File([new TextDecoder('windows-1252').decode(data)],'vehicles/supercar/'+file));
function adapt(m){
 const original=m.nodes.slice(0,m.base),key=i=>original[i].id;
 const hub=id=>/^(?:[fr]w1|exs)/.test(id);
 const points=new Map(),nodes=[['id','posX','posY','posZ','nodeWeight','collision']],beams=[['id1:','id2:','beamSpring','beamDamp','beamDeform','beamStrength','breakGroup']],triangles=[['id1:','id2:','id3:']],hydros=[['id1:','id2:']];
 const add=(id,x,y,z,kg,col=true)=>{points.set(id,[x,y,z]);nodes.push([id,x,y,z,kg,col])};
 const edges=new Set();
 function link(a,b,k=1800000,d=165,yieldN=48000,strength=108000,group=''){
  const id=[a,b].sort().join(':');
  if(a===b||edges.has(id))return;
  if(!points.has(a)||!points.has(b))throw Error('Unknown joint '+id);
  edges.add(id);beams.push([a,b,k,d,yieldN,strength,group])
 }
 const cage=ids=>ids.forEach((a,i)=>ids.slice(0,i).forEach(b=>link(a,b,2300000,130,40000,105000)));
 // Centre the original chassis and turn the longitudinal X axis towards -Y.
 for(const {id,p:[u,v,w],mass,col} of original){
  let x=-v,y=u-.95,z=w-.104;
  if(hub(id)){y=id[0]==='r'?1.635:-1.65;z=.445+(id.endsWith('h')?.15:id.endsWith('b')?-.15:0);if(id.endsWith('f'))y-=.16;if(id.endsWith('r')&&id.startsWith('ex'))y+=.16}
  if(id==='fc0'||id==='bc0')z=.48;
  if(!hub(id)&&Math.abs(x)>.77){
    const dy=y-(y<0?-1.65:1.635),dz=z-.445,dist=Math.hypot(dy,dz);
    if(dist<.50){y+=dy*(.50/dist-1);z+=dz*(.50/dist-1)}
  }
  add(id,x,y,z,hub(id)?4.8:/^sp/.test(id)?1.3:/^ch/.test(id)?6.8:4.5,col)
 }
 for(const [a,b] of m.beams){
  if(a>=m.base||b>=m.base||hub(key(a))||hub(key(b)))continue;
  const crumple=[key(a),key(b)].some(id=>/^(fc|bc|sp)/.test(id));
  if(crumple)link(key(a),key(b),870000,115,13600,36700);
  else link(key(a),key(b),2250000,175,43000,100000)
 }
 for(const [a,b,c,solid,,wheel] of m.tris){
  if(wheel<0&&solid&&![a,b,c].some(i=>hub(key(i))))triangles.push([key(a),key(b),key(c)])
 }
 // Pin the knuckle on a vertical kingpin with a steering link behind it.
 // The mod uses a custom steering input. This version drives ordinary hydros.
 const wheels=[['name','hubGroup','group','node1:','node2:','nodeS','nodeArm:','wheelDir']];
 for(const s of ['l','r']){
  const left=s==='l',sign=left?1:-1,side=s.toUpperCase(),ax='fw1'+s,rx='rw1'+s;
  const [up,low,front,back]=['h','b','f','r'].map(t=>'exs'+s+t);
  cage([ax,ax+s,up,low,front,back]);
  const fixed=left?['ch24','ch7','ch68','ch63']:['ch23','ch8','ch67','ch64'];
  for(const n of [up,low])for(const k of fixed)link(n,k,930000,410,68000,139000);
  const tie='rack'+side;
  add(tie,sign*.5,-1.49,.445,4,false);
  for(const k of fixed)link(tie,k);
  hydros.push([tie,back,{inputSource:'steering',factor:sign*.126,beamSpring:1670000,beamDamp:340,inRate:.44,outRate:.57,beamStrength:140000,beamDeform:95000}]);
  link(rx,rx+s,4800000,160);
  for(const n of [rx,rx+s])for(const k of left?['ch13','ch21','ch33','ch37']:['ch14','ch22','ch34','ch38'])link(n,k,1430000,360,68000,135000);
  for(const [a,name,arm] of [[rx,'R'+side,left?'ch13':'ch14'],[ax,'F'+side,low]]){
    const rear=name[0]==='R';
    wheels.push([name,'hub'+name,'tyre'+name,a,a+s,9999,arm,sign,{radius:.433,hubRadius:.301,tireWidth:rear?.337:.315,hubWidth:.28,numRays:16,pressurePSI:rear?30:28,brakeTorque:rear?2380:3200,parkingTorque:rear?4800:0,frictionCoef:1.14,hubNodeWeight:.44,nodeWeight:.39,wheelSideBeamSpring:305000,wheelSideBeamDamp:39,wheelTreadBeamSpring:1020000,wheelPeripheryBeamSpring:800000}])
  }
 }
 // Extra struts at the glass frame and pillars.
 for(const [s,f,b,c,d] of [[1,'fc15','bc1','ch94','ch95'],[-1,'fc19','bc3','ch93','ch96']]){
  const id=s>0?'roofL':'roofR';add(id,s*.67,-.57,1.49,5);
  for(const k of [f,b,c,d,'ch02',s>0?'ch2':'ch4'])link(id,k);
  link(f,c);link(b,d)
 }
 link('roofL','roofR');
 function panel(tag,list,mounts,latch){
  const ids=list.map(([id,...xyz])=>{add(id,...xyz,2.8);return id});cage(ids);
  for(const [i,id] of ids.entries())for(const mount of mounts)link(id,mount,320000,63,19000,i===2?7500:53000,i===2?latch:'');
  for(const i of [2,3])triangles.push([ids[0],ids[i],ids[i===2?3:1]])
 }
 panel('bonnet',[['h1rr',-.62,-1.44,1.098],['h1ll',.62,-1.44,1.098],['h5',0,-2.46,.85],['h4',.47,-2.23,.983],['h3',-.47,-2.23,.983],['h2',0,-1.67,1.11]],['ch59','ch60','ch61','ch62','ch1','ch3'],'hoodlatch');
 panel('boot',[['t1rr',-.55,.43,1.46],['t1ll',.55,.43,1.46],['t4',0,1.96,1.066],['t3',.57,1.9,1.1],['t2',-.57,1.9,1.1],['t5',0,.96,1.445]],['bc1','bc3','ch35','ch36','ch13','ch14'],'trunklatch');
 for(const s of ['l','r']){
  const sign=s==='l'?1:-1;
  panel('door'+s,[[1,.941,-.963,.34],[7,.941,-.963,1.055],[6,1.006,.285,.92],[12,1.01,.264,.33],[9,.79,-.516,1.47],[11,.79,.27,1.44],[4,1.065,-.3,.735]].map(([n,x,y,z])=>['d'+n+s,x*sign,y,z]),sign>0?['ch12','ch66','ch94','ch25','ch95']:['ch10','ch65','ch93','ch28','ch96'],'doorlatch_'+s.toUpperCase())
 }
 const car={slotType:'main',information:{authors:'Régis Meyssonnier / OpenBeam adaptation',name:'RM Monster Supercar'},nodes,beams,triangles,hydros,pressureWheels:wheels,
  refNodes:[['ref:','left:','back:','up:'],['ch4','ch2','ch27','ch93']],
  slots:[['type','default','description'],['rmDrive','rmRoad','Drive setup']]};
 const parts={rm_monster:car};
 const files={};
 for(const [key,label,power,awd,ratio,gears] of [['rmRoad','Road AWD',.077,true,3.55,[3.4,2.23,1.66,1.28,1,.8]],['rmTrack','Track AWD',.119,true,3.9,[3.1,2.14,1.59,1.26,1,.86,.75]],['rmSport','Sport RWD',.09,false,3.73,[3.32,2.14,1.52,1.18,1,.81]],['rmClub','Club RWD',.059,false,4.1,[3.4,2.23,1.6,1.22,.91]],['rmSprint','Sprint AWD',.147,true,4.35,m.engine.gears]]){
  const powertrain=[['type','name','inputName','inputIndex'],['combustionEngine','mainEngine','dummy',0],['frictionClutch','clutch','mainEngine',1],['manualGearbox','gearbox','clutch',1]];
  if(awd)powertrain.push(['differential','center','gearbox',1]);
  for(const a of awd?['F','R']:['R']){
   powertrain.push(['differential','diff'+a,awd?'center':'gearbox',awd&&a==='R'?2:1,{gearRatio:ratio,diffType:'lsd'}]);
   for(const [i,s] of ['L','R'].entries())powertrain.push(['shaft','axle'+a+s,'diff'+a,i+1,{connectedWheel:a+s}])
  }
  parts[key]={slotType:'rmDrive',information:{name:label},powertrain,mainEngine:{torque:[['rpm','torque'],...m.engine.curve.map(([r,t])=>[r,Math.round(t*power)])],idleRPM:850,maxRPM:8200,inertia:.285,friction:12,dynamicFriction:.028},gearbox:{gearRatios:[m.engine.reverse,0,...gears]},clutch:{lockTorque:Math.round(power*8500)}};
  files[label.replace(' ','_')+'.pc']={format:2,model:'rm_monster',parts:{rmDrive:key}}
 }
 return {...files,'info.json':{Name:'RM Monster Supercar',default_pc:'Road_AWD'},'rm_monster.jbeam':parts}
}
(async()=>{
 const db=await J.library(files),m=J.assemble(db,'supercar','supercar/config.pc');
 if(m.missing.length||m.base!==263||m.wheels.length!==4)throw Error('Unexpected source mod');
 const data=adapt(m),entry=Object.entries(data).map(([k,v])=>['vehicles/rm_monster/'+k,strToU8(JSON.stringify(v))]);
 const pack=zipSync(Object.fromEntries([...entry,['COPYING',fs.readFileSync(path.join(__dirname,'COPYING'))],['NOTICE.txt',fs.readFileSync(path.join(__dirname,'NOTICE.txt'))]]),{level:9,mtime:new Date(2000,0,1)});
 const mod=await J.library([new File([pack],'RM-Monster.zip')]),presets={};
 for(const k of J.configKeys(mod,'rm_monster')){
  let v=J.assemble(mod,'rm_monster',k,false);
  if(v.wheels.length!==4||v.act.length!==2||v.missing.length||v.notes.length||Object.keys(v.skipped).length)throw Error(k);
  presets[k]=v
 }
 fs.writeFileSync(path.join(__dirname,'RM-Monster.zip'),pack);
 fs.writeFileSync(path.join(__dirname,'setups.deflate'),z.deflateRawSync(JSON.stringify(presets),{level:9}))
})()
