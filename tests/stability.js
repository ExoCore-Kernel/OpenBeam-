'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{inflateRawSync}=require('node:zlib');
const {Engine}=require('../engine'),{course}=require('../pad');
const m=JSON.parse(inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')))['rm_monster/Road_AWD.pc'];
const sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm'));
const ix=Object.fromEntries(m.nodes.map((n,i)=>[n.id,i]));
// Rig bindings must survive a change of vehicle name.
m.model='renamed';
for(const [name,bit] of [['d14l',8],['d14r',16],['wsl',4],['rsr',32]]){
 sim.load(m,{hz:8000,self:true});
 assert.equal(sim.api.lab_impulse(ix[name],0,12,0),0);
 assert.equal(sim.sync()[20],bit,name);
}
console.log('Independent left, right, windscreen and rear glass hits passed');
const post=course().collider().filter(row=>row[0]>9&&row[0]<10.1&&row[1]>-15&&row[1]<-13);
assert(post.length>0);
for(const offset of [0,.7,1,1.25]){
 const terrain=post.map(row=>row.map((v,i)=>i===9?v:i%3===0?v-9.6+offset:i%3===1?v+10:v));
 sim.load(m,{hz:8000,self:true,lift:.03,speed:10,terrain});
 sim.step(14400,{});
 const s=sim.sync();
 assert(s[17]>0 && s[8]>0);
 assert.equal(s[20]&255,0,'powertrain or glazing damaged at '+offset+' m offset');
 console.log('10 km/h post',offset,'m offset, contacts',s[17],'damage mask',s[20]);
}
function bearing(a,b){
 const p=sim.pose;
 return Math.atan2(p[a*6+1]-p[b*6+1],p[a*6]-p[b*6]);
}
for(const hz of [2000,4000,8000,16000]){
 sim.load(m,{hz,self:true,lift:.03});
 let maxAngle=0;
 for(let i=0;i<(hz===8000?900:300);i++){
  sim.step(hz/100,{throttle:1,steering:i>50&&i<=230?1:i>250&&i<=450?-1:0});
  const s=sim.sync(),heading=bearing(ix.ch2,ix.ch4);
  assert.equal(s[10],0);assert.equal(s[20],0);
  for(const {record:[a,b]} of m.wheels){
   const angle=bearing(a,b)-heading-(m.nodes[a].p[0]<0?Math.PI:0);
   maxAngle=Math.max(maxAngle,Math.acos(Math.cos(angle))*180/Math.PI);
   assert(maxAngle<38,'steering inversion at '+hz+' Hz');
  }
 }
 assert(maxAngle>5 && sim.state[7]>30 && sim.pose.every(Number.isFinite));
 console.log(hz,'Hz, peak steering',maxAngle.toFixed(1),'degrees, no broken beams');
}
