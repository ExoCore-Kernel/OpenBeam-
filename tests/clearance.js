const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict');
const {Engine}=require('../engine'),{dimensions}=require('../well');
const models=JSON.parse(z.inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')));
const m=models['rm_monster/Road_AWD.pc'];
const sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm'));
const body=m.nodes.slice(0,m.base).map((n,i)=>/^(?:fc|ch|bc|d)\d/.test(n.id)?i:-1).filter(i=>i>=0);
const wells=m.wheels.map(w=>dimensions(m,w));
for(const car of Object.values(models)){
 sim.load(car,{self:true});
 assert.equal(sim.api.lab_wheel_contacts(),0);
 for(const w of car.wheels){
  const t=dimensions(car,w);assert(t.half>0&&t.radius>t.half&&Number.isFinite(t.offset))
 }
 sim.step(800);assert.equal(sim.sync()[10],0);
}
console.log('Loaded and settled',Object.keys(models).length,'presets for 0.1 s each');
for(const [test,speed,wall,lift,frames] of [['steering',0,0,.03,230],['2 m drop',0,0,2,150],['75 km/h',75,8,0,150],['105 km/h',105,8,0,100]]){
 sim.load(m,{hz:8000,speed,wall,lift,self:true});let peak=0;
 for(let i=0;i<frames;i++){
  sim.step(80,test==='steering'?{throttle:i<150?1:0,steering:i>45&&i<135?1:i>=145?-1:0}:{});
  sim.sync();const p=sim.pose;
  assert(p.every(Number.isFinite));
  for(const w of wells){
   const a=w.i*6,b=w.j*6,x=p[a]-p[b],y=p[a+1]-p[b+1],z=p[a+2]-p[b+2],len=Math.hypot(x,y,z);
   const u=x/len,v=y/len,t=z/len;
   const cx=(p[a]+p[b])/2+u*w.offset,cy=(p[a+1]+p[b+1])/2+v*w.offset,cz=(p[a+2]+p[b+2])/2+t*w.offset;
   for(const j of body){
    const r=6*j,dx=p[r]-cx,dy=p[r+1]-cy,dz=p[r+2]-cz,d=dx*u+dy*v+dz*t;
    if(Math.abs(d)>=w.half)continue;
    peak=Math.max(peak,Math.min(w.half-Math.abs(d),w.radius-Math.hypot(dx-u*d,dy-v*d,dz-t*d)));
   }
  }
 }
 console.log(test,'max sampled chassis node overlap', (1000*peak).toFixed(2),'mm, broken beams',sim.state[10],'wheel impulses',sim.api.lab_wheel_contacts());
 assert(peak<(speed>75?.008:.001));
 if(wall)assert(sim.api.lab_wheel_contacts()>0);else assert.equal(sim.state[10],0);
}
sim.load(m,{self:false,wall:8,speed:75});sim.step(5600);assert.equal(sim.api.lab_wheel_contacts(),0);
console.log('Self-collision switch passed')
