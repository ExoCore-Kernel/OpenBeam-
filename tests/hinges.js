'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),{Engine}=require('../engine');
const presets=JSON.parse(require('zlib').inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')));
const sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm')),base=presets['rm_monster/Road_AWD.pc'];
function advance(sec,c={park:1,brake:1}){
 sim.step(Math.round(sec*sim.hz),c);sim.sync();assert(sim.pose.every(Number.isFinite));return sim.panelData
}
const modes=()=>Array.from(sim.panelData.slice(4,8));
for(const [name,m] of Object.entries(presets)){
 sim.load(m,{self:true});assert.equal(sim.panels,15,name);assert.deepEqual(modes(),[0,0,0,0])
}
console.log('Hinges located in all',Object.keys(presets).length,'presets');
sim.load(base,{self:true});advance(.2);
const before=sim.pose.slice();
for(let i=0;i<4;i++)assert.equal(sim.panel(i,1),0);
advance(1.1);
assert.deepEqual(modes(),[1,1,1,1]);
for(const [i,stop] of [66,64,64,76].entries())assert(Math.abs(sim.panelData[i]-stop)<2);
for(const [pivot,tip] of [['h1ll','h5'],['d7l','d6l'],['d7r','d6r'],['t1ll','t4']]){
 function displacement(n){const k=6*base.nodes.findIndex(o=>o.id===n);return Math.hypot(...[0,1,2].map(i=>sim.pose[k+i]-before[k+i]))}
 assert(displacement(pivot)<.09);assert(displacement(tip)>.48);
}
console.log('Panel angles in degrees',...Array.from(sim.panelData.slice(0,4),x=>x.toFixed(1)));
for(let i=0;i<4;i++)sim.panel(i,0);
advance(1.3);assert.deepEqual(modes(),[0,0,0,0]);assert.equal(sim.state[10],0);assert.equal(sim.state[20],0);
console.log('Closed, latched, zero broken beams and no component faults');
sim.panel(1,1);advance(.86);assert.deepEqual(modes(),[0,1,0,0]);
sim.panel(1,2);advance(.15);assert.deepEqual(modes(),[0,4,0,0]);
sim.panel(1,0);advance(1.15);assert.deepEqual(modes(),[0,0,0,0]);
console.log('Left door opened, swung free, and re-latched independently');
sim.load(base,{self:true,speed:75,wall:8});let peak=0;
for(let i=0;i<120;i++){advance(.01,{});peak=Math.max(peak,sim.panelData[0])}
assert.equal(modes()[0],3);assert(peak>40&&peak<90);assert.equal(sim.panel(0,0),-2);
console.log('75 km/h impact, peak bonnet angle',peak.toFixed(1),'degrees, broken latch refused to relock');
sim.load(base,{self:true});assert.deepEqual(modes(),[0,0,0,0]);assert.equal(sim.panel(-1,0),-1);
const other={...base,model:'other',rig:null};sim.load(other);assert.equal(sim.panels,0);assert.equal(sim.panel(1,1),-1);
console.log('Reset and unsupported models passed');
sim.load(base,{speed:75,wall:22,self:true});
sim.panel(1,1);sim.panel(2,1);sim.panel(3,1);advance(.85,{});
assert.deepEqual(modes().slice(1),[1,1,1]);const open=Array.from(sim.panelData.slice(1,4));
advance(.38,{});assert(modes().slice(1).every(x=>x===3||x===4));
assert(open.some((x,i)=>Math.abs(sim.panelData[i+1]-x)>5));
console.log('Pre-opened doors and boot came off their stops in a wall impact',...Array.from(sim.panelData.slice(1,4),x=>x.toFixed(1)));
// Test the other latches without requesting any panel movement.
for(const [slot,id,force] of [[1,'d6l',[60,0,0]],[2,'d6r',[-60,0,0]],[3,'t4',[0,0,60]]]){
 sim.load(base,{self:true});advance(.1,{});
 assert.equal(sim.api.lab_impulse(base.nodes.findIndex(n=>n.id===id),...force),0);
 advance(.5,{});
 assert.deepEqual(modes(),[0,1,2,3].map(i=>i===slot?3:0));
 assert(sim.panelData[slot]>10);
 console.log(id,'released independently under a local 60 N s impulse after 0.5 s',sim.panelData[slot].toFixed(1),'degrees');
}
