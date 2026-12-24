// Test driver. Only the inputs and camera are scripted. No damage or slip cues.
function controls(t){
 const park=t>=.9&&t<2.1?1:0;
 return {throttle:!park&&t<3.3?1:0,gear:3,park,steering:t>.82&&t<1.14?.045:0}
}
function camera(f){
 const mix=(x,y,q)=>x+(y-x)*q;
 let t,az,el,zoom,lift=.32;
 if(f<1.5){
   let q=f/1.5;t=mix(.14,.9,q);az=mix(.86,1.76,q);el=mix(.092,.167,q);zoom=1.17-.13*q;
 }else if(f<4){
   let q=(f-1.5)/2.5;t=mix(.9,2.24,q);az=mix(2.64,2.04,q);el=mix(.215,.105,q);zoom=.97-.072*Math.sin(Math.PI*q);
 }else if(f<6.5){
   let q=(f-4)/2.5;t=mix(2.24,2.54,q);az=mix(1.79,1.59,q);el=mix(.12,.21,q);zoom=1.062+.12*q;lift=.27;
 }else{
   let q=Math.min(1,(f-6.5)/4);t=mix(2.54,5.95,q);az=mix(1.51,1.013,q*q*(3-2*q));el=mix(.17,.226,q);zoom=1.18+.13*q;lift=.32+q*.37;
 }
 return {t,az,el,zoom,lift};
}
module.exports={camera,controls}
