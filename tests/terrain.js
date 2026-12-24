const {Engine}=require('../engine'),fs=require('fs'),J=require('../map'),f=require('../tests/files');
(async()=>{
const m=JSON.parse(require('zlib').inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')))['rm_monster/Road_AWD.pc'];
let t=await J.readMap([f(process.argv[2])]);
console.log(t.name,t.version,t.n,t.base,t.lift,t.spawns[0]);
const sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm')).load(m,{lift:t.lift,self:true});for(let i=0;i<30;i++){
 t.update(sim,sim.state[1],sim.state[2]);sim.step(800,{throttle:i<10?0:1});let s=sim.sync();
 if(i%10===9)console.log('t',s[0],'pos',...s.slice(1,4),'speed',s[7],'broken',s[10],'terrain contacts',s[17],'ground',s[13])
}
})()
