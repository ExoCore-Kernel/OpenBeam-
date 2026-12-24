const T=require('three');
// Mark the collision plane in the wall tests. The near face is the Y limit of the solver.
module.exports=function(){
 const g=new T.Group(),canvas=document.createElement('canvas');canvas.width=2048;canvas.height=256;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#999994';ctx.fillRect(0,0,2048,256);
 let seed=27;const rand=()=>((seed=48271*seed%2147483647)/2147483647);
 for(let i=0;i<130000;i++){ctx.fillStyle=rand()>.55?'#fffbdd19':'#11131824';ctx.fillRect(rand()*2048,rand()*256,1+rand()*4,1+rand()*1.2)}
 for(let x=0;x<2048;x+=256){
   ctx.fillStyle='#505354';ctx.fillRect(x,0,2,256);ctx.fillStyle='#dfdfd6';ctx.fillRect(x+2,0,1,256);
   for(let y of [78,194])for(let u of [30,226]){ctx.fillStyle='#3d4044';ctx.beginPath();ctx.arc(x+u,y,3,0,7);ctx.fill()}
 }
 ctx.fillStyle='#222932';ctx.fillRect(0,0,2048,48);ctx.fillRect(0,237,2048,19);
 for(let x=-32;x<2080;x+=96){
  ctx.fillStyle='#ffb733';ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+50,0);ctx.lineTo(x+22,48);ctx.lineTo(x-28,48);ctx.fill()
 }
 ctx.fillStyle='#16212c';ctx.fillRect(0,110,2048,50);ctx.font='bold 30px sans-serif';ctx.fillStyle='#ffcd55';
 for(let x of [42,554,1066,1578])ctx.fillText('DRIVELAB    /    IMPACT   01',x,146);
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;tex.wrapS=T.RepeatWrapping;tex.wrapT=T.RepeatWrapping;tex.repeat.set(-3,-1);
 const wall=new T.Mesh(new T.BoxGeometry(48,.66,2),new T.MeshStandardMaterial({map:tex,roughness:.83}));
 wall.castShadow=wall.receiveShadow=true;wall.position.z=.97;g.add(wall);
 for(let x of [-7,7]){
  const post=new T.Mesh(new T.CylinderGeometry(.04,.04,1.4,8),new T.MeshStandardMaterial({color:0x1d2327}));post.rotation.x=Math.PI*.5;post.position.set(x,0,2.64);g.add(post);
  const light=new T.Mesh(new T.CylinderGeometry(.095,.095,.24,10),new T.MeshStandardMaterial({emissive:0xff5405,emissiveIntensity:3}));light.rotation.x=Math.PI*.5;light.position.set(x,0,3.35);g.add(light)
 }
 return g;
}
