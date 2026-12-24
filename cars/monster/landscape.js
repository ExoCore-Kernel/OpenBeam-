// SPDX-License-Identifier: GPL-3.0-only
// Staging for the menu photograph. The gameplay camera is independent.
const T=require('three');
function landscape(scene,terrain){
 let seed=921;
 const rnd=()=>((seed=seed*48271%2147483647)/2147483647);
 terrain.height=(x,y)=>{
  const sn=Math.sin,r=Math.hypot(x,y),mid=18*sn(.025*y)*Math.min(1,Math.max(0,(-y-70)/110));
  const edge=Math.max(0,Math.abs(x-mid)-4);
  return -.027*Math.max(0,-y-25)+Math.max(0,-y-26)*.026*sn(.033*y)+
    Math.min(edge*.09,1)*(.6+.56*sn(x*.24)+.35*sn(y*.24)+.65*sn((x+y)*.096))+
    Math.min(edge*.023,1)*Math.max(0,Math.min(73,r-18))*(.18+.091*sn(x*.053+y*.061)+.122*sn(y*.039))+
    Math.min(1,Math.max(0,(r-133)*.007))*52*(1+.29*sn(x*.036+y*.005)+.13*sn(y*.067+x*.043)+.048*sn(y*.195+x*.129))
 };
 const verts=[],col=[];
 const q=(a,b,c,tone)=>{for(const p of [a,b,c]){verts.push(...p);col.push(tone*.53,tone,tone*.68)}};
 function pine(x,y,h){
  let z=terrain.height(x,y)-.38*h/10,b=.033+rnd()*.065;
  for(let i=0;i<6;i++){
   let r=h*(.189-i*.021),m=z+h*(i*.14+.085),top=[x,y,m+h*(.32-.018*i)];
   const ring=[];
   for(let j=0;j<13;j++){
    const a=j*Math.PI*2/13+i,sz=r*(.62+.45*rnd());
    ring.push([x+sz*Math.sin(a),y+sz*Math.cos(a),m+.08*h*rnd()])
   }
   for(let j=0;j<ring.length;j++)q(ring[(j+1)%ring.length],ring[j],top,b*(.55+i*.16)*(.66+.65*rnd()))
  }
 }
 for(let i=0;i<4300;i++){
  const x=(rnd()-.425)*311,y=-rnd()*233-4;
  if(Math.abs(x-18*Math.sin(.025*y)*Math.min(1,Math.max(0,(-y-70)/110)))>7&&Math.hypot(x,y)>12)
   pine(x,y,2.7+rnd()*9.7)
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals();
 const pines=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide}));pines.castShadow=pines.receiveShadow=true;
 scene.add(pines);
}
module.exports=landscape;
