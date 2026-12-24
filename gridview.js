const T=require('three');
import {texture,decodeDDS} from './textures'
export function gridScene(scene,terrain){
 const raw=terrain.grid.tex,group=new T.Group(),pool=[];
 function load(id,color=true){
  if(!raw[id])return null;
  try{let t=texture(decodeDDS(raw[id]),color);pool.push(t);return t}catch(e){return null}
 }
 let grid=load('grid')||load('grid2'),pave=load('pavement'),norm=load('norm',false),block=load('block'),bn=load('bn',false);
 const origin=terrain.localOrigin();
 const layers=new T.DataTexture(terrain.layers,terrain.n,terrain.n,T.RedFormat);
 layers.needsUpdate=true;pool.push(layers);
 const scans={soil:load('dirt'),grass:load('grass'),ledge:load('rock'),mud:load('mud'),sand:load('sand'),ice:load('ice'),macroG:load('macro',false)};
 const layered=Object.values(scans).every(Boolean);
 const cliffs=new T.MeshStandardMaterial({color:0xc1b2a1,map:load('stone')||scans.ledge,side:T.DoubleSide,roughness:.92});
 const marking=load('sign');
 if(marking){
   const stripes=new T.MeshStandardMaterial({color:0xffefbf,map:marking,side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.89,polygonOffset:true,polygonOffsetFactor:-1});
   pool.push(stripes);
   const pts=[],coords=[],world=new T.Vector2();
   for(const line of terrain.markings.slice(0,500)){
     for(let i=1;i<Math.min(line.length,300);i++){
       let [x,y,,w]=line[i-1], [u,v,,h]=line[i],len=Math.hypot(x-u,y-v);
       if(!(len>.01&&len<1200&&w>0&&w<200&&h>0&&h<200))continue;
       for(let [f,s] of [[0,-1],[1,1],[0,1],[0,-1],[1,-1],[1,1]]){
         const k=s*(f?h:w)*.5/len,a=(f?u:x)+(v-y)*k,b=(f?v:y)-(u-x)*k;
         pts.push(a,b,terrain.height(a-origin[0],b-origin[1])+origin[2]+.009);coords.push((1+s)*.5,f*len/10)
       }
     }
   }
   let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));g.computeVertexNormals();
   if(pts.length){let o=new T.Mesh(g,stripes);o.receiveShadow=true;group.add(o)}
 }
 const floor=new T.MeshStandardMaterial({color:0xc5c6ca,roughness:.72,map:pave,normalMap:norm,normalScale:new T.Vector2(.46,-.46)});
 floor.userData.contact={value:new T.Vector4()};
 floor.onBeforeCompile=s=>{
  s.uniforms.contact=floor.userData.contact;s.uniforms.originXY={value:new T.Vector2(...origin)};
  if(layered){
   s.uniforms.layerField={value:layers};
   s.uniforms.boxG={value:new T.Vector3(terrain.sx+.5,terrain.sy+.5,terrain.n)};
   for(let id in scans)s.uniforms[id]={value:scans[id]};
   s.uniforms.stepG={value:terrain.step};
  }
  if(grid)s.uniforms.lines={value:grid};
  s.vertexShader='varying vec2 metre;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmetre=position.xy;');
  s.fragmentShader='varying vec2 metre;uniform vec4 contact;uniform vec2 originXY;uniform sampler2D lines,soil,grass,ledge,mud,sand,ice,layerField,macroG;uniform vec3 boxG;uniform float stepG;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec2 ground=metre+originXY;
    vec2 delta=metre-contact.xy;
    vec2 local=vec2(dot(delta,contact.zw),dot(delta,vec2(-contact.w,contact.z)))/vec2(1.24,2.61);
    float ao=mix(.06,1.,smoothstep(.25,1.16,length(local*local)));
    vec3 slab=diffuseColor.rgb*.91+.063;
    ${grid?'vec3 guide=texture2D(lines,ground*.1).rgb;slab*=.31+1.70*guide;':''}
    ${layered?`
      float idx=floor(texture2D(layerField,(metre/stepG+boxG.xy)/boxG.z).r*255.+.5);
      vec2 gu=ground*.16;
      float macroDetail=texture2D(macroG,ground*.043).g;
      slab*=.48+1.08*macroDetail;
      if(idx==1.)slab=texture2D(soil,gu).rgb;
      if(idx==2.)slab=texture2D(grass,gu*1.8).rgb*vec3(.78,.84,.52);
      if(idx==3.)slab=texture2D(ledge,gu*.64).rgb;
      if(idx==4.)slab=texture2D(mud,gu).rgb;
      if(idx==5.)slab=texture2D(sand,gu*1.7).rgb;
      if(idx==6.)slab=texture2D(ice,gu).rgb*vec3(.61,.78,.94);
    `:''}
    diffuseColor.rgb=slab*ao;
  `)
 };
 floor.customProgramCacheKey=()=>'grid'+(+!!grid)+(+layered);
 const props=new T.MeshStandardMaterial({color:0xcad1de,map:block,normalMap:bn,normalScale:new T.Vector2(.42,-.42),side:T.DoubleSide,roughness:.72});
 const buckets=new Map();
 for(const {bounds:b,p,uv,path} of terrain.grid.parts){
  const rock=path.includes('rock_faces');
  const key=(rock?'r':'o')+Math.floor((b[0]+b[3])/100)+','+Math.floor((b[1]+b[4])/100);
  if(!buckets.has(key))buckets.set(key,{pts:[],tex:[],n:0,rock});
  const m=buckets.get(key);m.pts.push(p);m.tex.push(uv);m.n+=p.length;
 }
 for(const item of buckets.values()){
  const pos=new Float32Array(item.n),uv=new Float32Array(item.n/3*2);let k=0;
  for(let j=0;j<item.pts.length;j++){pos.set(item.pts[j],k);uv.set(item.tex[j],k/3*2);k+=item.pts[j].length}
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(pos,3));geom.setAttribute('uv',new T.BufferAttribute(uv,2));geom.computeVertexNormals();
  const o=new T.Mesh(geom,item.rock?cliffs:props);o.receiveShadow=true;o.castShadow=true;group.add(o)
 }
 group.position.fromArray(origin).negate();scene.add(group);
 return {floor,group,dispose(){scene.remove(group);for(const o of group.children)o.geometry.dispose();props.dispose();cliffs.dispose();pool.forEach(t=>t.dispose())}}
}
