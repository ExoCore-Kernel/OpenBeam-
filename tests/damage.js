const fs=require('node:fs'),{Engine}=require('../engine'),{slide}=require('../damage'),assert=require('node:assert');
const m=JSON.parse(require('node:zlib').inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')))['rm_monster/Road_AWD.pc'];
const sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm'));
const load=(speed=0,wall=0)=>sim.load(m,{hz:8000,speed,wall,self:true});
function run(t,c={}){sim.step(Math.round(t*8000),c);let s=sim.sync();assert(sim.pose.every(Number.isFinite));return s}
for(const speed of [0,25,75]){
 load(speed,speed?8:0);
 let s=run(speed?1.4:2,{throttle:speed?0:1});
 console.log(speed,s[7],s[10],s[20],s[8],s[18]); if(!speed)assert(!s[20] && s[7]>20);
 if(speed===25)assert(!(s[20]&1));
 if(speed===75){assert.equal(s[20]&(32|1024|2048),0);assert(s[20]&4);assert(s[20]&1);s=run(.2,{throttle:1});assert(s[8]===0&&s[18]===0)}
}
load(84);
let s=run(.36,{gear:3,throttle:1});assert.strictEqual(s[20],0);
s=run(.36,{gear:3,park:1});
console.log('slip',Array.from(s.slice(24,28)));assert(slide(s,0)>.7&&slide(s,2)>.7&&slide(s,1)<.1);
load();sim.api.lab_fail(8);assert(sim.sync()[20]===8);assert(run(.2,{throttle:1})[18]>0);
load();assert(sim.sync()[20]===0);sim.api.lab_fail(2);s=run(7,{throttle:1,gear:0});assert(s[21]>90&&s[21]<95&&!(s[20]&1));
s=run(49,{throttle:1,gear:0});console.log('cooling',s[20],s[8],s[21]);assert((s[20]&3)===3&&s[8]===0);
console.log('Damage and braking tests passed')
