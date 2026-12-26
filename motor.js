const {dimensions,place,clearWells}=require('./well');
const T=require('three'),{mask,channels}=require('./damage');
import {unzipSync} from 'fflate'

const V=T.Vector3,vec=(a,i)=>new V().fromArray(a,i*6),mat=(color,metalness=.05,roughness=.6,opt={})=>new T.MeshStandardMaterial({color,metalness,roughness,...opt});
export function wheel(){
 const pivot=new T.Group(),metal=mat(0xe0e1e5,.78,.235),dark=mat(0x26272b,.52,.56),rubber=mat(0x17191c,0,.78),brake=mat(0x878887,.75,.39);
 const add=(geo,m,x=0,y=0,z=0)=>{
  let mesh=new T.Mesh(geo,m);mesh.castShadow=true;mesh.receiveShadow=true;mesh.position.set(x,y,z);pivot.add(mesh);return mesh
 };
 const disk=(r,depth,x,col)=>add(new T.CylinderGeometry(r,r,depth,48),col,x).rotation.z=Math.PI/2;
 let shape=[[-.087,.194],[-.099,.208],[-.102,.232],[-.102,.24],[-.099,.247],[-.1,.25],[-.101,.257],[-.098,.274],[-.093,.29],[-.084,.3],[-.070,.305]];
 for(let j=-2;j<=2;j++){let x=.029*j;shape.push([x-.003,.305],[x-.002,.301],[x+.002,.301],[x+.003,.305])}
 shape.push(...shape.slice(0,11).reverse().map(([x,r])=>[-x,r]));
 const tyre=add(new T.LatheGeometry(shape.map(([x,r])=>new T.Vector2(r,x)),64),rubber);tyre.rotation.z=-Math.PI/2;rubber.side=T.DoubleSide;
 disk(.199,.137,0,dark);disk(.147,.017,.074,brake);
 for(let j=0;j<4;j++)add(new T.TorusGeometry(.108+.009*j,.0017,5,48),dark,.082).rotation.y=Math.PI/2;
 disk(.058,.03,.092,metal);disk(.026,.01,.109,dark);
 for(let i=0;i<5;i++){
  let t=i*2*Math.PI/5;for(let side of [-1,1]){
   const a=new T.Shape();a.moveTo(.031,.002);a.lineTo(.051,.019);a.lineTo(.185,.048);a.lineTo(.191,.034);a.lineTo(.083,.002);a.closePath();
   const g=new T.ExtrudeGeometry(a,{depth:.012,bevelEnabled:true,bevelThickness:.0027,bevelSize:.0024,bevelSegments:2});
   g.scale(1,side,1);g.rotateY(-Math.PI/2);g.rotateX(-t);metal.side=T.DoubleSide;add(g,metal,.111);
  }
  let bolt=add(new T.CylinderGeometry(.006,.006,.009,6),dark,.110,.04*Math.sin(t),.04*Math.cos(t));bolt.rotation.z=Math.PI/2;
 }
 add(new T.TorusGeometry(.193,.011,10,64),metal,.093).rotation.y=Math.PI/2;
 add(new T.TorusGeometry(.211,.0018,6,64),mat(0x28282a),.101).rotation.y=Math.PI/2;
 add(new T.BoxGeometry(.028,.045,.092),mat(0x971509,.3),.076,.124,0);
 return pivot;
}
function bind(m,g){
 const pos=g.attributes.position.array,ids=new Uint16Array(pos.length),weights=new Float32Array(pos.length),base=g.userData.bindPositions;
 const hubs=new Set(m.wheels.flatMap(w=>w.record.slice(0,2)));
 const body=m.nodes.slice(0,m.base).map((n,i)=>hubs.has(i)||/^(?:d|h|mi|t)\d/.test(n.id)||/^(?:[fr]w\d|exs|rack)/i.test(n.id)?null:n.p);
 for(let k=0;k<pos.length;k+=3){
  let a=1e8,b=1e8,c=1e8,A=0,B=0,C=0;
  for(let j=0;j<body.length;j++){
   const v=body[j];if(!v)continue;const d=(v[0]-base[k])**2+(v[1]-base[k+1])**2+(v[2]-base[k+2])**2;
   if(d<c){if(d<b){c=b;C=B;if(d<a){b=a;B=A;a=d;A=j}else{b=d;B=j}}else{c=d;C=j}}
  }
  ids[k]=A;ids[k+1]=B;ids[k+2]=C;let x=1/(a+.012),y=1/(b+.012),z=1/(c+.012);
  weights[k]=x/(x+y+z);weights[k+1]=y/(x+y+z);weights[k+2]=z/(x+y+z);
 }
 return delta=>{
  for(let i=0;i<pos.length;i+=3)for(let j=0;j<3;j++)pos[i+j]=base[i+j]+delta[3*ids[i]+j]*weights[i]+delta[3*ids[i+1]+j]*weights[i+1]+delta[3*ids[i+2]+j]*weights[i+2];
  g.attributes.position.needsUpdate=true;
 }
}
// Once suspension nodes tear free the body follows the surrounding chassis
// instead of being pulled out to the detached hubs and track rods.
function bodyBinding(m,g){
 const pos=g.attributes.position.array,base=g.userData.bindPositions,total=pos.length/3;
 const ids=new Uint16Array(total*12),weights=new Float32Array(total*12);
 const hull=m.nodes.slice(0,m.base).map((n,i)=>({i,p:n.p,id:n.id})).filter(n=>/^(?:fc|ch|bc|sp|roof)/i.test(n.id));
 if(hull.length<13)return bind(m,g);
 const list=new Float32Array(13);
 for(let j=0;j<total;j++){
  const k=3*j,u=12*j;list.fill(1e7);
  for(let n of hull){
   let p=n.p,d=(p[0]-base[k])**2+(p[1]-base[k+1])**2+(p[2]-base[k+2])**2;
   if(d>=list[12])continue;
   let slot=12;while(slot&&list[slot-1]>d){list[slot]=list[slot-1];if(slot<12)ids[u+slot]=ids[u+slot-1];slot--}
   list[slot]=d;if(slot<12)ids[u+slot]=n.i;
  }
  let sum=0;
  for(let a=0;a<12;a++){let v=(1-list[a]/(list[12]+.0001))/(list[a]+.042);sum+=weights[u+a]=v*v}
  for(let a=0;a<12;a++)weights[u+a]/=sum;
 }
 return delta=>{
  for(let j=0;j<total;j++){
   let x=0,y=0,z=0;
   for(let i=12*j;i<12*j+12;i++){
    const t=ids[i]*3,w=weights[i];x+=delta[t]*w;y+=delta[t+1]*w;z+=delta[t+2]*w
   }
   pos[j*3]=base[j*3]+x;pos[j*3+1]=base[j*3+1]+y;pos[j*3+2]=base[j*3+2]+z
  }
  g.attributes.position.needsUpdate=true;
 };
}

export class Motor{
 constructor(scene){
  this.shell=new T.Group();scene.add(this.shell);this.rims=Array.from({length:4},()=>wheel());scene.add(...this.rims);
  const pack=unzipSync(Uint8Array.from(atob(CARPACK),x=>x.charCodeAt(0)));
  const windowGlass=new T.MeshPhysicalMaterial({color:0x25465a,metalness:.21,roughness:.088,clearcoat:.92,clearcoatRoughness:.07,transparent:true,opacity:.46,depthWrite:false,side:T.DoubleSide});
  const materials={
    paint:new T.MeshPhysicalMaterial({color:0xc41729,metalness:.43,roughness:.239,clearcoat:1,clearcoatRoughness:.074}),
    carbon:mat(0x22252a,.41,.32),alloy:mat(0x39404b,.55,.31),seats:mat(0x14161a,.03,.8),
    leather:mat(0x932524,.06,.54),cabin:mat(0x2c2d31,.14,.62),trim:mat(0x131416,.12,.48),
    metal:mat(0xbec7d4,.89,.18),reflector:mat(0x30383d,.64,.27)
  };
  this.glass=windowGlass;this.seat=new V();
  this.tint=materials.paint.color;
  this.panels={};
  this.shattered=mat(0x9ab9c4,.22,.45,{transparent:true,opacity:.77,side:T.DoubleSide});
  this.shattered.onBeforeCompile=shader=>{
   shader.vertexShader='attribute vec2 paneUV; varying vec2 glassUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nglassUV=paneUV;');
   shader.fragmentShader='varying vec2 glassUV;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec2 q=glassUV*11.;
    vec2 b=floor(q),f=fract(q);
    float a=6.,d=6.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
     vec2 h=vec2(float(i),float(j)),v=b+h;
     vec2 r=h+.15+.7*fract(sin(vec2(dot(v,vec2(23.4,41.8)),dot(v,vec2(54.2,8.7))))*2174.)-f;
     float u=dot(r,r);d=min(d,max(a,u));a=min(a,u);
    }
    outgoingLight+=vec3(1.3,1.6,1.9)*(1.-smoothstep(.008,.043,d-a));
    #include <opaque_fragment>
   `)
  };
  this.busted=mat(0x393331,.28,.69);
  for(let id of channels.slice(2,8))materials[id]=windowGlass;
  for(let id of channels.slice(8)){
    let rear=id.startsWith('tail');
    materials[id]=mat(rear?0xba0811:0xe0f3ff,.26,.17,{emissive:rear?0xff1709:0xf0f8ff});
  }
  for(let name of Object.keys(pack).filter(s=>s.endsWith('.v')).map(s=>s.slice(0,-2))){
   let [key,zone]=name.split('.'),material=materials[key];if(!material)continue;
   const data=new Int16Array(pack[name+'.v'].buffer),g=new T.BufferGeometry();
   for(let [key,first,stride,scale] of [['position',0,3,10000],['normal',3,3,32000]]){
    const a=new Float32Array(data.length/6*stride);for(let j=0;j<a.length;j++)a[j]=data[6*Math.floor(j/stride)+first+j%stride]/scale;
    g.setAttribute(key,new T.BufferAttribute(a,stride));
   }
   if(material===windowGlass){
    const p=g.attributes.position,uv=[];
    for(let i=0;i<p.count;i++)uv.push(p.getX(i),p.getZ(i)+.74*p.getY(i));
    g.setAttribute('paneUV',new T.Float32BufferAttribute(uv,2));
   }
   g.setIndex(new T.BufferAttribute(new Uint32Array(pack[name+'.i'].buffer),1));
   let mesh=new T.Mesh(g,material);mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=material!==windowGlass;
   if(channels.includes(key))this.panels[name]={mesh,material,key};mesh.userData.zone=zone;
   material.side=T.DoubleSide;
   mesh.name=name;
   g.userData.bindPositions=g.attributes.position.array.slice();
   g.userData.bindNormals=g.attributes.normal.array.slice();
   this.shell.add(mesh);
  }
 }
 update(m,pose,sim,view){
  this.seat.fromArray(m.rig?.seat||[.405,-.21,1.278]);
  this.glass.opacity=view?.driver ? .115 : .36;this.shattered.opacity=view?.driver?.42:.71;
  this.tint.setHex(sim?.paint??0xc41729);
  const failed=sim?.state[20]||0;
  for(const {mesh,material,key:name} of Object.values(this.panels)){
    let broken=!!(failed&mask(name)),lamp=name.startsWith('lamp')||name.startsWith('tail');
    mesh.visible=!broken||lamp||name==='windshield';
    mesh.material=broken?(lamp?this.busted:this.shattered):material;
    if(lamp)material.emissiveIntensity=name.startsWith('tail')?(sim?.state[23]>.03?2.3:(sim?.lights?.4:0)):sim?.lights?4:0;
  }
  if(m!==this.m){
   this.m=m;this.wells=m.wheels.map(w=>dimensions(m,w));
   for(let {geometry:g} of this.shell.children){g.attributes.position.array.set(g.userData.bindPositions);g.attributes.normal.array.set(g.userData.bindNormals);g.attributes.normal.needsUpdate=true}
   
   this.separate=this.shell.children.map(s=>require('./skin').bindPart(m,s.geometry,s.userData.zone));
   this.deform=this.shell.children.map((s,i)=>this.separate[i]||bodyBinding(m,s.geometry));this.delta=new Float32Array(3*m.base);
   this.skinDelta=this.delta.slice();
   // Cache neighbours in the undeformed shell. Torn fragments stop
   // contributing to the shared skin, even if internally well braced.
   const hull=m.nodes.slice(0,m.base).map((n,i)=>i).filter(i=>/^(?:fc|ch|bc|sp|roof)/i.test(m.nodes[i].id));
   this.supports=hull.map(i=>{
     const [x,y,z]=m.nodes[i].p;
     const near=hull.filter(j=>i!==j).map(j=>{
       const [a,b,c]=m.nodes[j].p;
       return [j,(a-x)**2+(b-y)**2+(c-z)**2]
     }).sort((a,b)=>a[1]-b[1]);
     return {i,near}
   });
   this.anchors=[[.7,1,.5],[-.7,1,.5],[.7,-1,.5],[-.7,-1,.5]].map(([x,y,z])=>m.nodes.slice(0,m.base).map(({p:[u,v,w]},i)=>[(x-u)**2+(y-v)**2+(z-w)**2,i]).filter(x=>/^ch\d/.test(m.nodes[x[1]].id)).sort((a,b)=>a[0]-b[0]).slice(0,8).map(x=>x[1]));
  }
  const active=sim?.attached;
  const mid=(group,rest)=>{
   const keep=active?group.filter(i=>active[i]):group;
   const ids=keep.length?keep:group;
   return ids.reduce((p,i)=>p.add(rest?new V(...m.nodes[i].p):vec(pose,i)),new V()).multiplyScalar(1/ids.length)
  };
  const frame=rest=>{
   let [a,b,c,d]=this.anchors.map(g=>mid(g,rest)),x=a.clone().add(c).sub(b).sub(d).normalize(),y=a.clone().add(b).sub(c).sub(d),z=new V().crossVectors(x,y).normalize();y.crossVectors(z,x);
   return new T.Matrix4().makeBasis(x,y,z).setPosition(a.add(b).add(c).add(d).multiplyScalar(.25));
  };
  let tf=frame(false).multiply(frame(true).invert());tf.decompose(this.shell.position,this.shell.quaternion,this.shell.scale);
  const inv=tf.invert();
  for(let j=0;j<m.base;j++){let dp=vec(pose,j).applyMatrix4(inv).sub(new V(...m.nodes[j].p));dp.toArray(this.delta,j*3)}
  this.wells.forEach((w,i)=>{
   place(w,this.rims[i],pose,inv);
   w.detached=!!active&&(!active[w.i]||!active[w.j])
  });
  let torn=sim?.state[10]>0;
  // Interpolate compression across a tear from surviving neighbours.
  // Local displacement limits scale with their spacing, so an isolated
  // point cannot turn a small triangle into a long spike.
  if(torn){
   this.skinDelta.set(this.delta);
   for(const {i,near} of this.supports){
    const src=m.nodes[i].p,lo=3*i,gone=active&&!active[i];
    let x=0,y=0,z=0,sum=0,nearest=0,count=0;
    for(const [j,d2] of near){
     if(active&&!active[j])continue;
     if(!count)nearest=Math.sqrt(d2);
     const p=m.nodes[j].p,k=3*j,w=1/(d2+.025),crush=gone ? .72 : 0;
     const dx=this.delta[k]+crush*(p[0]-src[0]);
     const dy=this.delta[k+1]+crush*(p[1]-src[1]);
     const dz=this.delta[k+2]+crush*(p[2]-src[2]);
     const scale=w*Math.min(1,1.12/(Math.hypot(dx,dy,dz)||1));
     x+=scale*dx;y+=scale*dy;z+=scale*dz;sum+=w;
     if(++count===8)break
    }
    sum=sum||1;x/=sum;y/=sum;z/=sum;
    const dx=this.delta[lo]-x,dy=this.delta[lo+1]-y,dz=this.delta[lo+2]-z;
    const t=gone?0:Math.min(.91,(.045+.49*nearest)/(Math.hypot(dx,dy,dz)||1));
    x+=t*dx;y+=t*dy;z+=t*dz;
    const travel=Math.min(1,1.06/(Math.hypot(x,y,z)||1));
    this.skinDelta[lo]=x*travel;this.skinDelta[lo+1]=y*travel;this.skinDelta[lo+2]=z*travel;
   }
  }
  this.deform.forEach((f,i)=>f(torn&&!this.separate[i]?this.skinDelta:this.delta,sim?.panelData));
  for(const part of this.shell.children){
    const g=part.geometry,changed=clearWells(g,this.wells);
    if(torn||changed)g.computeVertexNormals();
    else if(g.userData.recalc&&!part.userData.zone){
      g.attributes.normal.array.set(g.userData.bindNormals);g.attributes.normal.needsUpdate=true
    }
    g.userData.recalc=torn||changed>0;
  }
 }
}
