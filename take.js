const {Engine}=require('./engine'),{Scenery}=require('./scenery'),{readMap}=require('./map'),{inflateSync}=require('fflate'),{slide}=require('./damage');
const bytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
const m=JSON.parse(new TextDecoder().decode(inflateSync(bytes(LAB_MODELS))))['rm_monster/Road_AWD.pc'];
let sim,scene,terrain,clock=0,wall=66;
window.startTake=async function(){
 terrain=await readMap([document.querySelector('#mapin').files[0]]);
 if(!terrain.grid?.faces)throw Error('Use GridMap.zip with static shapes');
 terrain.spawn(0);
 scene=new Scenery(true);sim=new Engine(bytes(LAB_WASM)).load(m,{lift:terrain.lift,terrain:terrain.collider(),hz:8000,self:true,speed:100,wall});
 terrain.update(sim,0,0);
 return terrain.details;
}
const {camera,controls}=require('./route');
window.takeFrame=(i,width=1024,height=576,fps=24,paint=true)=>{
 const cam=camera(i/fps),end=Math.round(cam.t*8000);
 if(end<clock)throw Error('Take frames must be in order');
 while(clock<end){
  const next=Math.min(end,clock+80-clock%80);
  sim.step(next-clock,controls(Math.floor(clock/80)/100));clock=next;
 }
 const s=sim.sync(),xyz=Array.from(s.subarray(1,4));
 if(!paint){scene.motor.update(m,sim.pose,sim);scene.effects.update(sim,scene.motor);return null}
 const pic=scene.draw(m,sim.pose,xyz,wall,terrain,cam,width,height,sim);
 return [[i,i/fps,cam.t,...xyz,s[7],s[8],s[9],s[10],s[17],sim.inputs.throttle,s[20],s[21],s[22],s[23],...Array.from({length:4},(_,k)=>slide(s,k)),s[18]],pic.toDataURL('image/jpeg',.971).split(',')[1]];
}
