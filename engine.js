'use strict';
function records(m,scene={}){
  const e=m.engine;
  return [
    m.nodes.map(n=>[...n.p,n.mass,n.mu,+n.col,+n.self,n.wheel,n.kind,require('./damage').mask(n.glass)]),
    m.beams,m.tris,m.bars,m.slides,m.act,m.wheels.map(w=>w.record),
    [[e.idle,e.max,e.inertia,e.friction,e.dynamic,e.reverse,e.clutch,+e.electric]],
    e.curve,e.gears.map(x=>[x]),scene.terrain||[]
  ];
}
const kinds=['node','beam','triangle','torsion bar','slider','actuator','wheel','engine','torque point','gear ratio','terrain'];
class Engine{
  constructor(wasm){
    this.api=new WebAssembly.Instance(wasm instanceof WebAssembly.Module?wasm:new WebAssembly.Module(wasm)).exports;
  }
  load(m,scene={}){
    this.model=m;const a=this.api,n=m.nodes.length,b=m.beams.length;
    this.hz=scene.hz||8000;
    if(a.lab_begin(n,b,m.fixed,this.hz,scene.gravity??-9.80665))throw Error('Vehicle count or frequency outside limits');
    let input=new Float32Array(a.memory.buffer,a.lab_buffer(),64);
    records(m,scene).forEach((rows,k)=>rows.forEach((row,i)=>{
      input.fill(0);input.set(row);
      let err=a.lab_put(k,i);
      if(err)throw Error('Invalid '+kinds[k]+' #'+i+' ('+err+')')
    }));
    let err=a.lab_start((scene.speed||0)/3.6,scene.lift||0,scene.wall||0,scene.self?1:0);
    if(err)throw Error('Simulation setup failed ('+err+')');
    const memory=a.memory.buffer;
    this.pose=new Float32Array(memory,a.lab_pose(),n*6);
    this.broken=new Uint8Array(memory,a.lab_broken(),b);
    this.attached=a.lab_attached?new Uint8Array(memory,a.lab_attached(),n):null;
    this.state=new Float32Array(memory,a.lab_status(),32+m.wheels.length*8);
    this.inputs={};require('./damage').watch(this);require("./panels").attach(this);this.api.lab_panel_status();
    return this;
  }
  panel(i,cmd){let r=this.api.lab_panel_command(i,cmd);this.api.lab_panel_status();return r}
  status(){this.api.lab_panel_status();this.api.lab_status();return this.state}
  sync(){this.api.lab_pose();this.api.lab_broken();return this.status()}
  step(ticks,c={}){
    this.inputs={...c};
    const err=this.api.lab_step(ticks,c.throttle||0,c.steering||0,c.brake||0,c.park||0,c.gear??99);
    if(err)throw Error(err<=-100?'Instability at node '+this.model.nodes[-100-err].id+'. Reset and increase the solver rate.':'Invalid controls or inactive simulation');
  }
}
module.exports={Engine,records};
