'use strict';
// Keep physically separate contacts independent, including when the keyboard is used.
class TouchInput {
 constructor(){this.held=new Map();this.steerId=null;this.steering=0}
 press(id,key){this.held.set(id,key)}
 active(key){for(const value of this.held.values())if(value===key)return true;return false}
 slide(id,x){
  if(this.steerId!==null&&id!==this.steerId)return;
  this.steerId=id;
  this.steering=Math.sign(x)*Math.min(1,Math.max(0,(Math.abs(x)-.055)/.76))
 }
 release(id){this.held.delete(id);if(id===this.steerId){this.steerId=null;this.steering=0}}
 clear(){this.held.clear();this.steerId=null;this.steering=0}
}
function install(start){
 const input=new TouchInput(),byId=id=>document.getElementById(id);
 const steer=byId('steerPad'),pedals=Array.from(document.querySelectorAll('[data-k]'));
 function draw(){
  for(const b of pedals)b.classList.toggle('pressed',input.active(b.dataset.k));
  steer.style.setProperty('--wheel',50+input.steering*34+'%');
  steer.classList.toggle('pressed',input.steerId!==null)
 }
 function reset(){input.clear();draw()}
 function move(e){
  const rect=steer.getBoundingClientRect();
  if(rect.width)input.slide(e.pointerId,2*(e.clientX-rect.left)/rect.width-1);
  draw()
 }
 for(const b of [...pedals,steer]){
  b.oncontextmenu=e=>e.preventDefault();
  b.onpointerdown=e=>{
   if(e.button!==0||b===steer&&input.steerId!==null)return;
   e.preventDefault();b.setPointerCapture(e.pointerId);start();
   if(b===steer)move(e);else{input.press(e.pointerId,b.dataset.k);draw()}
  };
  b.onpointerup=b.onlostpointercapture=b.onpointercancel=e=>{input.release(e.pointerId);draw()}
 }
 steer.onpointermove=e=>{if(input.steerId===e.pointerId)move(e)};
 return {input,reset}
}
module.exports={TouchInput,install};
