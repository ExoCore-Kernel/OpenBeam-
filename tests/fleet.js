const {Engine}=require('../engine'),fs=require('node:fs'),J=require('../import'),f=require('./files'),assert=require('node:assert');
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/../DriveLab.wasm'));
(async()=>{
 const args=process.argv.slice(2);
 const models=args.length?null:JSON.parse(require('node:zlib').inflateRawSync(fs.readFileSync(__dirname+'/../cars/monster/setups.deflate')));
 let db=args.length?await J.library(args.map(f)):null;
 if(db)console.log('Read',db.files,'JBeam files,',db.notes.length,'parse warnings');
 const keys=db?J.configKeys(db,'rm_monster'):Object.keys(models);
 assert(keys.length>0,'No RM Monster configurations found');
 let out=[];
 for(const c of keys){
   let m=db?J.assemble(db,'rm_monster',c):models[c],sim=new Engine(wasm);
   const test=()=>sim.load(m,{hz:8000,self:true});
   try{
    test();sim.step(8000);let s=sim.sync();let idle=s[10],pressure=m.wheels.map((w,j)=>s[33+8*j].toFixed(2));
    sim.step(8000,{throttle:1});let accel=sim.sync()[7];
    sim.step(4000,{brake:1});let brake=sim.sync()[7];
    sim.load(m,{hz:8000,speed:75,wall:8,self:true});sim.step(8000);s=sim.sync();
    assert(!idle&&accel>0&&brake<accel&&s[11]>0&&s[10]>0&&sim.pose.every(Number.isFinite));
    let result={config:c,parts:m.active.length,missing:m.missing.length,nodes:m.nodes.length,beams:m.beams.length,triangles:m.tris.length,idleBroken:idle,psi:pressure.join('/'),driveKmh:+accel.toFixed(3),brakeKmh:+brake.toFixed(3),impactBroken:s[10],skipped:m.skipped};
    out.push(result);console.log(JSON.stringify(result));
   }catch(e){console.error(c,e);process.exitCode=1}
 }
 console.log('Finished',out.length,'of',keys.length);
})()
