// SPDX-License-Identifier: GPL-3.0-only
// Optional offline renderer for the menu and garage photographs.
const {Scenery}=require('../../scenery'),{Engine}=require('../../engine'),{inflateSync}=require('fflate');
const bytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
const m=JSON.parse(new TextDecoder().decode(inflateSync(bytes(LAB_MODELS))))['rm_monster/Road_AWD.pc'];
const sim=new Engine(bytes(LAB_WASM)),scene=new Scenery(true,false);
let terrain=require('../../pad').course();
window.captureCar=async({w=1280,h=720,az=.82,el=.159,zoom=1.15,lift=.22,offset=0,paint=0xc41729,open=false,slate=false,lights=true,wall=false}={})=>{
 if(slate&&!terrain.slate){terrain=await require('../../map').readMap([document.getElementById('mapin').files[0]]);require('./landscape')(scene.scene,terrain)}
 terrain.spawn(0);sim.load(m,{self:true,lift:terrain.lift,terrain:terrain.collider?.(),wall:wall?8:0,speed:wall?75:0});
 sim.paint=paint;sim.lights=lights;
 if(open)for(let i=0;i<4;i++)sim.panel(i,1);
 for(let i=0;i<(open?100:wall?36:35);i++){terrain.update(sim,sim.state[1],sim.state[2]);sim.step(80,wall?{}:{park:1,brake:1});sim.sync()}
 const pic=scene.draw(m,sim.pose,Array.from(sim.state.slice(1,4)),wall?8:0,terrain,{az,el,lift,zoom,offset},w,h,sim);
 return pic.toDataURL('image/jpeg',.949)
};
