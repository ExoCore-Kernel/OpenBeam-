'use strict';
// Reproduce the Freeroam straight and probe the wall at higher speeds.
// The old 75 km/h test alone missed broken hinge feedback and mesh spikes.
const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib');
const {Engine}=require('../engine'),{course}=require('../pad'),{clearWells}=require('../well');
const m=JSON.parse(z.inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')))['rm_monster/Road_AWD.pc'];
const sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm'));
const w={axis:{x:1,y:0,z:0},center:{x:0,y:0,z:0},radius:.433,half:.165};
// Directly above and below an axle. Ignoring the vertical component
// amplified small offsets into metre-long triangles at the rear arches.
const v=Float32Array.of(.02,.0002,.43,-.01,.0001,-.46,.02,.43,.0002);
assert.equal(clearWells({attributes:{position:{array:v}}},[w]),2);
assert(Math.abs(v[2]-.441)<1e-5 && Math.abs(v[5]+.46)<1e-5 && Math.abs(v[7]-.441)<1e-5);
console.log('Wheel clearance projection passed');
const track=course().collider();
for(const speed of [150,195,0]){
 const wall=speed?8:170;
 const terrain=track.map(row=>row.map((v,i)=>i%3===1?v+170-wall:v));
 sim.load(m,{hz:8000,self:true,lift:.03,terrain,speed});
 assert(sim.attached.every(Boolean));
 if(!speed)sim.step(2720,{park:1,brake:1});
 let hit=-1,incoming=0,peak=0,penetration=0,settled=Infinity;
 for(let i=0;i<600;i++){
  const last=sim.state[7];
  sim.step(200,{throttle:speed?0:1});
  const s=sim.sync(),p=sim.pose;
  if(hit<0){
   if(!s[17])continue;
   hit=i;incoming=last;
   assert(incoming>145,'did not reach a high-speed impact');
  }
  assert(p.every(Number.isFinite));
  let energy=0,center=0,mass=0;
  for(let j=0;j<m.nodes.length;j++){
   const {col,glass,mass:kg}=m.nodes[j],k=6*j;
   // A detached door can fly over the wall and hit its back face.
   // Measure actual intrusion into the block from the nearest face.
   if(col&&!glass)penetration=Math.max(penetration,Math.min(
    4-Math.abs(p[k]),.99-Math.abs(p[k+1]+wall+.88),1.3-Math.abs(p[k+2]-1.3)
   ));
   energy+=.5*kg*(p[k+3]**2+p[k+4]**2+p[k+5]**2);
   if(!sim.attached[j])continue;
   center+=kg*p[k+1];mass+=kg;
   if(i-hit>=12)peak=Math.max(peak,Math.hypot(p[k+3],p[k+4],p[k+5]));
  }
  assert(mass>s[14]*.4 && Math.abs(s[2]-center/mass)<.002,'lost the main vehicle');
  if(i-hit>=120){settled=energy;break}
 }
 assert(hit>=0 && sim.state[10]>0);
 assert(peak<65,'runaway hinge or wheel');
 assert(penetration<.014,'wall tunnelling');
 assert(settled<14000,'energy persisted three seconds after impact');
 console.log(speed?'Short approach':'Freeroam from rest',incoming.toFixed(1),'km/h, peak intrusion',(penetration*1000).toFixed(2),'mm, residual energy',Math.round(settled),'J');
 // Smoke, temperature and independent debris can still advance. Check
 // actual coordinates of the wreck, not just the rounded speedometer.
 const input={throttle:speed?0:1};
 sim.step(sim.hz*4,input);sim.sync();
 const snapshot=sim.pose.slice();
 for(let i=0;i<4;i++){
  sim.step(sim.hz/4,input);sim.sync();
  for(let j=0;j<m.nodes.length;j++)if(sim.attached[j]){
   for(let k=0;k<3;k++){
    assert.equal(sim.pose[j*6+k],snapshot[j*6+k],m.nodes[j].id+' drifted');
    assert.equal(sim.pose[j*6+3+k],0,m.nodes[j].id+' still moving');
   }
  }
 }
 console.log('No attached node drift from 7 to 8 seconds after impact');
 // A new external impulse must wake the assembly immediately.
 const id=m.nodes.findIndex((n,j)=>sim.attached[j]&&n.id==='ch2');
 assert(id>=0);assert.equal(sim.api.lab_impulse(id,0,15,0),0);
 sim.step(1);sim.sync();assert.notEqual(sim.pose[6*id+1],snapshot[6*id+1]);
}
