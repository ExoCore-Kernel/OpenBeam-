// An original practice area that doesn't need a map archive.
// The same indexed geometry is used for scenery and for triangle contacts.
const T=require('three');
const V=T.Vector3;
function course(){
 const rows=[],shapes=[];
 function add(geo,x,y,z,color,rot=0){
  geo.rotateZ(rot);geo.translate(x,y,z);
  const p=geo.attributes.position.array,ix=geo.index?.array;
  for(let k=0;k<(ix?.length||p.length/3);k+=3){
   const face=[];for(let j=0;j<3;j++){
    const i=(ix?ix[k+j]:k+j)*3;face.push(p[i],p[i+1],p[i+2])
   }
   if(Math.max(face[2],face[5],face[8])>.001)rows.push([...face,.98]);
  }
  shapes.push({geo,color})
 }
 const box=(x,y,l,b,h,color,rot=0)=>add(new T.BoxGeometry(l,b,h),x,y,h/2,color,rot);
 function ramp(x,y,width,length,rise){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([0,0,-.008,width,0,-.008,0,-length,rise,width,-length,rise,0,-length,-.04,width,-length,-.04],3));
  g.setIndex([0,2,1,1,2,3,2,4,3,3,4,5,0,4,2,1,3,5]);
  const geo=g.toNonIndexed();geo.computeVertexNormals();add(geo,x-width/2,y,0,0xc9c7bc)
 }
 ramp(-12,-48,7,9,2.3);ramp(-23,-81,8,11,4.4);
 for(let j=0;j<8;j++){
   let post=new T.CylinderGeometry(.285,.36,1.35,16);post.rotateX(Math.PI/2);
   add(post,12+2.4*(j%2?1:-1),-14-j*15,.675,0xff6515)
 }
 for(let j=0;j<11;j++)box(24,-30-1.45*j,6,.37,.06+.011*j,0x535966);
 // One solid block. Internal faces between slabs trap deeply loaded nodes.
 box(0,-170.88,8,1.98,2.6,0xb9bab7);
 for(let side of [-1,1])for(let j=0;j<15;j++)box(side*37,-13*j+9,1,12.96,.94,j%3?0xd9dbd0:0xe9511c);
 for(let j=0;j<8;j++)box(-59+j*16,51,15.85,2,3.5+j%4*1.8,j%2?0xc4c9d0:0x626d7d);
 return {course:true,rows:[],sx:0,sy:0,step:1,lift:.03,base:0,shapes,height:()=>0,collider:()=>rows,spawn(){},update(){}}
}
function drawPad(scene,t){
 let group=new T.Group(),seed=3467;
 const r=()=>((seed=seed*48271%2147483647)/2147483647);
 const tex=document.createElement('canvas');tex.width=tex.height=512;
 const c=tex.getContext('2d');c.fillStyle='#71747a';c.fillRect(0,0,512,512);
 for(let j=0;j<125000;j++){
   c.fillStyle=r()>.57?'#e3e1d63d':'#090a0b36';c.fillRect(r()*512,r()*512,r()*2+.6,1+r())
 }
 let map=new T.CanvasTexture(tex);map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 const floor=new T.MeshStandardMaterial({map,roughness:.74});floor.userData.contact={value:new T.Vector4()};
 floor.onBeforeCompile=s=>{
   s.uniforms.contact=floor.userData.contact;
   s.vertexShader='varying vec2 met;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmet=position.xy;');
   s.fragmentShader='varying vec2 met;uniform vec4 contact;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec2 d=met-contact.xy;
    vec2 local=vec2(dot(d,contact.zw),dot(d,vec2(-contact.w,contact.z)))/vec2(1.25,2.64);
    float occ=mix(.075,1.,smoothstep(.22,1.07,length(local*local)));
    vec2 joint=abs(fract(met/6.+.5)-.5)*6.;
    float line=min(joint.x,joint.y);diffuseColor.rgb*=.64+.36*smoothstep(0.,.021+fwidth(line),line);
    if(met.y<21.&&met.y>-171.&&abs(met.x)<36.){
      float dist=abs(mod(met.x,12.)-6.);
      float margin=max(.022,fwidth(dist));
      vec3 paint=abs(met.x)>16.?vec3(.83,.46,.076):vec3(.70,.74,.77);
      float border=1.-smoothstep(.061,.061+margin,dist);
      float dash=(1.-smoothstep(.044,.044+margin,abs(dist-.32)))*step(3.,mod(met.y,5.));
      float staging=(1.-smoothstep(.15,.19,abs(met.y+3.)))*step(abs(met.x),5.9);
      diffuseColor.rgb=mix(diffuseColor.rgb,paint,.91*max(staging,max(border,dash)));
    }
    diffuseColor.rgb*=occ;
   `)
 };
 const materials=new Map();
 for(let {geo,color} of t.shapes){
   if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.7,side:T.DoubleSide}));
   let o=new T.Mesh(geo,materials.get(color));o.castShadow=o.receiveShadow=true;group.add(o);
 }
 const decal=document.createElement('canvas');decal.width=1024;decal.height=128;
 let ctx=decal.getContext('2d');ctx.font='900 96px sans-serif';ctx.fillStyle='#f2ebcc';ctx.fillText('01   /   BRAKING',40,104);
 let tag=new T.CanvasTexture(decal);tag.colorSpace=T.SRGBColorSpace;tag.anisotropy=4;
 let lab=new T.Mesh(new T.PlaneGeometry(7.8,1.2),new T.MeshStandardMaterial({map:tag,transparent:true,opacity:.88,depthWrite:false}));
 lab.position.set(0,-7,.004);lab.rotation.z=Math.PI;lab.receiveShadow=true;group.add(lab);
 for(let layer=0;layer<2;layer++){
   let points=[];const radius=310+layer*96;
   for(let i=0;i<=150;i++){let a=i*Math.PI/75,x=radius*Math.cos(a),y=radius*Math.sin(a);
    points.push(x,y,-3,x,y,16+Math.sin(3*a)*9+Math.sin(8*a+layer)*6+17*r()+layer*13)
   }
   let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
   let ids=[];for(let j=0;j<300;j+=2)ids.push(j,j+1,j+2,j+2,j+1,j+3);
   g.setIndex(ids);g=g.toNonIndexed();g.computeVertexNormals();group.add(new T.Mesh(g,new T.MeshStandardMaterial({color:0x394758,flatShading:true,side:T.DoubleSide})))
 }
 scene.add(group);
 return {floor,group,dispose(){scene.remove(group);group.children.forEach(o=>{o.material.dispose();o.geometry.dispose()});tag.dispose();map.dispose()}}
}
module.exports={course,drawPad};
