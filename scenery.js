const T=require('three'),{Effects}=require('./effects');
import {gridScene} from './gridview'
import {Motor} from './motor'
import {Structure} from './structure'
const {Cockpit}=require('./cockpit');
import {decodeDDS,texture} from './textures'
const V=T.Vector3, sun=new V(-.666,-.746,.088).normalize()
const glsl=`
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
 float a=.5,k=0.;
 for(int i=0;i<7;i++){k+=a*noise(p);p=mat2(1.62,1.24,-1.24,1.62)*p+3.41;a*=.51;}return k;
}`
function skybox(scene,renderer,sun,night=0,twilight=0){
 const dome=new T.Scene();
 const box=new T.Mesh(new T.BoxGeometry(200,200,200),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{sun:{value:sun},night:{value:night},twilight:{value:twilight}},
  vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 ray;uniform vec3 sun;uniform float night,twilight;${glsl}
  void main(){
   vec3 d=normalize(ray);float h=max(0.,d.z);float t=max(0.,dot(d,sun));
   vec3 horizon=mix(vec3(.61,.79,1.08),vec3(1.67,.805,.35),pow(t,8.));
   vec3 c=mix(horizon,vec3(.018,.107,.32),pow(1.-exp(-9.4*h),.85));
   vec2 p=1.49*d.xy/(h+.085);p.y*=1.8;
   float f=fbm(p+fbm(.37*p)+.13*fbm(1.8*p));
   vec3 clouds=mix(vec3(.32,.44,.62),vec3(2.05,1.77,1.39),smoothstep(.4,.7,f+.1*noise(4.*p)));
   float cover=smoothstep(.47,.735,f)*smoothstep(0.,.12,h);
   c=mix(c,clouds,cover*.89);c+=vec3(1.,.7,.362)*(.24*pow(t,9.)+1.26*pow(t,130.)+1.4*pow(t,2200.)+35.*smoothstep(.99989,.99994,t));
   if(d.z<0.) c=mix(vec3(.092,.073,.052),horizon,exp(d.z*11.));
   vec3 dusk=mix(vec3(.9,.25,.075),vec3(.018,.016,.094),smoothstep(0.,.37,h));
   c=mix(c,c*.37+dusk*(.35+pow(t,3.)),twilight);
   float star=step(.998,hash(floor(490.*d.xy/(.5+h))))*smoothstep(.05,.45,h);
   vec3 midnight=mix(vec3(.03,.055,.115),vec3(.003,.007,.022),smoothstep(0.,.56,h));
   midnight+=vec3(.59,.74,1.)*(.16*star+.14*pow(t,80.)+3.*smoothstep(.99981,.9999,t));
   c=mix(c,midnight,night);
   gl_FragColor=vec4(c,1.);
  }`
 }));dome.add(box);
 let target=new T.WebGLCubeRenderTarget(320,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 const cam=new T.CubeCamera(.2,250,target);cam.update(renderer,dome);
 scene.background=scene.environment=target.texture;
 scene.environmentIntensity=.65;scene.backgroundIntensity=.99;
 box.geometry.dispose();box.material.dispose();return target;
}
function terrainGeo(t,cx,cy){
 const g=new T.BufferGeometry(),points=[],indices=[],uv=[],colors=[],layers=[],grid=[];
 for(let i=-134;i<=134;i++){
  let a=Math.abs(i);grid.push(Math.sign(i)*(a<=51?a:a<88?51+4*(a-51):a<120?199+14*(a-88):647+80*(a-120)));
 }
 let size=grid.length;
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   let x=cx+grid[i]*t.step,y=cy+grid[j]*t.step,z=t.height(x,y),k=i+j*size;
   points.push(x,y,z);uv.push(x/4,y/4);
   let r=.82+.105*Math.sin(.337*x+.1*y)+.11*Math.sin(y*.2+x*.03)+.14*Math.sin(x*1.34+y*1.9);
   const lowland=T.MathUtils.smoothstep(100-(z+t.base),0,100);
   colors.push(1.04*r*(1-.39*lowland),r*(.95-.15*lowland),r*(.88-.42*lowland));
   if(t.layer){let label=t.layer(x,y);layers.push(+(label===0),+(label===1),+(label===2),+(label===3))}
   if(i&&j){
    const a=k-size-1,b=k-size,c=k-1;
    if(Math.min(points[3*a+2],points[3*b+2],points[3*k+2])>-1e6)indices.push(a,b,k);
    if(Math.min(points[3*a+2],points[3*c+2],points[3*k+2])>-1e6)indices.push(a,k,c);
   }
 }
 if(layers.length)g.setAttribute('levels',new T.Float32BufferAttribute(layers,4));
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g
}
function layerMaps(t){
 if(!t?.surfaces)return null;
 if(t._images)return t._images;
 let maps={};
 try{
  let i=0;
  for(const id of ['albedo','g1','n1','g2','n2','dirt','nd','sandy','ns']){
   const b=decodeDDS(t.surfaces[i++]);
   if(b.w*b.h>4194304)throw Error('Surface dimensions');
   maps[id]=texture(b,id[0]!=='n');
   maps[id].anisotropy=id==='albedo'?2:1;
  }
  return t._images=maps;
 }catch(e){for(let k of Object.values(maps))k.dispose();console.warn(e);return null}
}
function layersShader(material,maps,t){
 let base=material.onBeforeCompile;
 const pre='varying vec4 layerWeight;\n';
 material.customProgramCacheKey=()=> 'cliff_layers_v2';
 material.onBeforeCompile=s=>{
  base(s);
  for(const [k,v] of Object.entries(maps))s.uniforms[k]={value:v};
  s.uniforms.site={value:new T.Vector3(t.sx,t.sy,t.n)};
  s.vertexShader=pre+'attribute vec4 levels;\n'+s.vertexShader.replace('stone=position;','layerWeight=levels;stone=position;');
  s.fragmentShader=pre+'uniform vec3 site;uniform sampler2D albedo,g1,n1,g2,n2,dirt,nd,sandy,ns;\n'+s.fragmentShader;
  let a=s.fragmentShader.indexOf('#include <map_fragment>'),b=s.fragmentShader.indexOf('#include <color_fragment>',a);
  s.fragmentShader=s.fragmentShader.slice(0,a)+`
    vec3 n=normalize(sn);
    vec2 st=stone.xy+site.xy;
    vec2 aUV=(st+.5)/site.z;
    vec3 atlas=texture2D(albedo,aUV).rgb;
    vec2 vegUV=st*.245;
    vec2 dirtUV=st*.218;
    vec3 grit=texture2D(dirt,dirtUV).rgb;
    vec2 ledge=st/12.;
    vec3 rk=texture2D(map,ledge).rgb;
    float steep=1.-smoothstep(.45,.92,n.z);
    vec2 cliff=vec2(st.x*.78-st.y*.63,stone.z)/10.;
    vec3 flank=texture2D(map,cliff).rgb;
    rk=mix(rk,flank,steep);
    vec3 macro=texture2D(map,st/40.+.17).rgb;
    vec4 wt=layerWeight;
    float grass=wt.x+wt.y;
    float stoneAmt=clamp(1.-dot(wt,vec4(1.)),0.,1.);
    float blend=clamp(steep*.97+stoneAmt+(rk.g-.18)*1.4*(1.-stoneAmt)*stoneAmt,0.,1.);
    vec3 land=texture2D(g1,vegUV).rgb*wt.r*vec3(.90,1.,.75)
             +texture2D(g2,vegUV*1.34).rgb*wt.g*vec3(.9,1.,.87)
             +grit*wt.b*vec3(1.09,.91,.76)
             +texture2D(sandy,st*.2).rgb*wt.a;
    land=land/max(.0001,1.-stoneAmt);
    vec3 rockColor=mix(atlas,vec3(.22,.20,.18),.54);
    vec3 rockValue=rockColor*(.36+3.42*rk)*(.72+1.48*macro);
    vec3 terrain=mix(atlas*(.22+4.16*land)*(.74+1.53*grit),rockValue,blend);
    vec2 delta=stone.xy-contact.xy;
    vec2 local=vec2(dot(delta,contact.zw),dot(delta,vec2(-contact.w,contact.z)))/vec2(1.29,2.61);
    float ao=mix(.17,1.,smoothstep(.14,1.,length(local*local)));
    diffuseColor.rgb*=terrain*ao*1.24;
  `+s.fragmentShader.slice(b);
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`
    vec2 bump=(texture2D(n1,vegUV).xy-.5)*wt.x+(texture2D(n2,vegUV*1.34).xy-.5)*wt.y
     +(texture2D(nd,dirtUV).xy-.5)*wt.z+(texture2D(ns,st*.2).xy-.5)*wt.w;
    vec2 cliffBump=texture2D(normalMap,cliff).xy-.5;
    vec2 rockBump=texture2D(normalMap,ledge).xy-.5;
    vec3 perturb=mix(vec3(rockBump.x,-rockBump.y,0.),vec3(.78*cliffBump.x,-.63*cliffBump.x,-cliffBump.y),steep);
    perturb=mix(vec3(bump.x,-bump.y,0.),perturb,blend);
    vec3 norm=normalize(n+(perturb-n*dot(n,perturb))*1.45);
    normal=normalize(mat3(viewMatrix)*norm);
  `);
 };
}

function rockMaterial(t){
 const files=t?.art;
 let map,normalMap;
 if(files?.length===2){
  try{map=texture(decodeDDS(files[0]));normalMap=texture(decodeDDS(files[1]),false)}catch(e){console.warn(e)}
 }
 if(!map){
  let pixels=new Uint8Array(512*512*4),seed=212;
  for(let i=0;i<pixels.length;i+=4){
   seed=(seed*48271)%2147483647;let v=seed%78+78;
   pixels.set([v+8,v+4,v,255],i);
  }
  map=texture({data:pixels,w:512,h:512});
 }
 let mat=new T.MeshStandardMaterial({map,normalMap:normalMap||null,normalScale:new T.Vector2(.82,.82),color:0xffffff,vertexColors:!!t,roughness:.89});
 mat.userData.contact={value:new T.Vector4(0,0,1,0)};
 mat.onBeforeCompile=s=>{
  s.uniforms.contact=mat.userData.contact;
  s.vertexShader='varying vec3 stone; varying vec3 sn;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n stone=position;sn=normal;');
  s.fragmentShader='varying vec3 stone; varying vec3 sn; uniform vec4 contact;\n'+s.fragmentShader;
 
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec2 tex=vMapUv*vec2(.2187,-.2198);
    vec3 n=normalize(sn);
    vec3 cliffs=mix(texture2D(map,stone.yz/6.).rgb,texture2D(map,stone.xz/6.).rgb,abs(n.y));
    float steep=smoothstep(.22,.74,1.-n.z);
    diffuseColor.rgb=mix(diffuseColor.rgb,cliffs,steep);
    ${t?.slate?`
     vec2 world=stone.xy+vec2(${Number(t.sx-384).toFixed(1)},${Number(t.sy-384).toFixed(1)});
     float center=18.*sin(.025*world.y)*clamp((-world.y-70.)/110.,0.,1.);
     float dx=world.x-center;
     float aa=clamp(fwidth(dx),.003,.2);
     float edge=1.-smoothstep(.052,.052+aa,abs(abs(dx)-3.65));
     float dash=(1.-smoothstep(.062,.062+aa,abs(dx)))*(1.-smoothstep(3.,3.08,mod(world.y,9.)));
     float noise=texture2D(map,vMapUv*2.).r;
     vec3 asphalt=vec3(.056,.059,.065)+vec3(noise*.22);
     asphalt*=1.-.22*exp(-pow(abs(abs(dx)-1.15)*2.5,2.));
     asphalt=mix(asphalt,vec3(.85,.86,.89),edge);
     asphalt=mix(asphalt,vec3(.98,.62,.12),dash);
     diffuseColor.rgb=mix(asphalt,diffuseColor.rgb*vec3(.55,.94,.49),smoothstep(4.3,4.46,abs(dx)+.14*noise));
    `:''}
    vec2 delta=stone.xy-contact.xy;
    vec2 local=vec2(dot(delta,contact.zw),dot(delta,vec2(-contact.w,contact.z)))/vec2(1.18,2.76);
    diffuseColor.rgb*=mix(.24,1.,smoothstep(.15,1.,length(local*local)));
 
    vec3 macro=texture2D(map,tex).rgb;
    vec3 grit=texture2D(map,vMapUv*3.71).rgb;
    diffuseColor.rgb*=min(vec3(1.55),.53+2.3*macro)*(.77+1.04*grit)*(1.-steep*.23);`);
 };
 let maps=layerMaps(t);
 if(maps&&normalMap){mat.vertexColors=false;layersShader(mat,maps,t)}
 return mat
}
function sea(){
 const water=new T.Mesh(new T.PlaneGeometry(36000,36000),new T.ShaderMaterial({
  uniforms:{sun:{value:sun},daylight:{value:1}},vertexShader:'varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}',
  fragmentShader:`uniform vec3 sun; uniform float daylight; varying vec3 wp;${glsl}
   void main(){
    vec3 d=normalize(wp-cameraPosition);float y=max(-d.z,0.);float t=max(0.,dot(d.xy,sun.xy));
    float w=fbm(wp.xy*vec2(.084,.19));
    vec3 base=mix(vec3(.028,.17,.23),vec3(.017,.073,.15),pow(1.-y,7.))*(.72+.62*w);
    vec3 refl=reflect(d,normalize(vec3(w*.17-.085,.14*(noise(wp.xy*vec2(.083,.17))-.5),1.)));
    base+=vec3(1.82,1.18,.58)*pow(max(0.,dot(refl,sun)),380.);
    vec3 haze=mix(vec3(.61,.79,1.08),vec3(1.67,.805,.35),pow(t,8.));
    gl_FragColor=vec4(daylight*mix(base,haze,.88*exp(-12.*y)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 }));water.receiveShadow=false;return water;
}
export class Scenery{
 constructor(film=false,compact=false){
  const renderer=this.r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,alpha:false});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.97;
  const scene=this.scene=new T.Scene();this.camera=new T.PerspectiveCamera(38,1,.055,25000);this.camera.up.set(0,0,1);
  this.sky=null;scene.fog=new T.FogExp2(0xb8c5d4,.00135);
  const bounce=this.bounce=new T.DirectionalLight(0xb1d1ff,.29);bounce.position.set(.76,.4,.45);scene.add(bounce);
  const light=this.key=new T.DirectionalLight(0xffce96,5.34);light.castShadow=true;
  Object.assign(light.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.2,far:48});light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.set(compact?768:film?1024:2048,compact?768:film?1024:2048);light.shadow.normalBias=.009;light.shadow.bias=-.00013;
  let ambient=this.ambient=new T.HemisphereLight(0xb2d6ff,0x998679,.48);ambient.position.set(0,0,1);scene.add(ambient,light,light.target);
  this.cockpit=new Cockpit(scene);this.water=sea();scene.add(this.water);
  this.effects=new Effects(scene);this.barrier=require('./wall')();scene.add(this.barrier);
  const far=this.farSun=new T.DirectionalLight(0xffe0b5,0);
  far.castShadow=true;far.shadow.mapSize.set(compact?1024:2048,compact?1024:2048);far.shadow.bias=-.00033;far.shadow.normalBias=.072;
  Object.assign(far.shadow.camera,{left:-165,right:165,top:165,bottom:-165,near:.4,far:650});
  far.shadow.camera.updateProjectionMatrix();far.shadow.autoUpdate=false;
  scene.add(far,far.target);far.visible=false;
  this.film=film;
  this.probe=new T.WebGLCubeRenderTarget(128,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  this.cube=new T.CubeCamera(.15,980,this.probe);
  this.lamps=[-1,1].map(x=>{
    const p=new T.SpotLight(0xfff4de,2350,68,.37,.63,2);p.visible=false;scene.add(p,p.target);return p
  });

 }
 draw(m,pose,center,wall,t,view,w,h,sim){
  const cam=this.camera,r=this.r,scene=this.scene;
  if(r.domElement.width!==w||r.domElement.height!==h)r.setSize(w,h,false);
  const detailed=m.rig?.mesh==='monster-v1';
  const vehicle=detailed?(this.packed??=new Motor(scene)):(this.structure??=new Structure(scene));
  if(vehicle!==this.motor){
    if(this.motor){this.motor.shell.visible=false;this.motor.rims.forEach(o=>o.visible=false)}
    this.motor=vehicle;this.probeOrigin=null
  }
  vehicle.shell.visible=true;vehicle.update(m,pose,sim,view);
  vehicle.rims.forEach((o,i)=>o.visible=i<m.wheels.length);
  this.cockpit.update(sim,vehicle,view);
  const hour=view.time??14;
  if(this.hour!==hour){
    this.hour=hour;
    const day=hour>=7&&hour<17,night=hour<5||hour>=20;
    this.night=night;this.dusk=!day&&!night;
    const angle=(hour-6)*Math.PI/12;
    const az=angle+1.4;
    this.sun=new V(Math.cos(az),Math.sin(az),night?.53:day?Math.max(.35,Math.sin(angle)):.115).normalize();
    this.sky?.dispose();this.sky=skybox(scene,r,this.sun,+night,+this.dusk);
    this.probeOrigin=null;
    const tint=night?0x84aeff:day?0xffe9d0:0xff9754;
    this.key.color.setHex(tint);this.farSun.color.setHex(tint);
    this.key.intensity=night?.195:day?3.35:2.55;
    this.bounce.intensity=night?.038:day?.31:.12;
    this.ambient.intensity=night?.105:day?.49:.28;
    scene.fog.color.setHex(night?0x132337:day?0xb6cada:0xdd936d);
    scene.backgroundIntensity=night?.48:day?.96:.78;
    this.water.material.uniforms.sun.value=this.sun;
    this.water.material.uniforms.daylight.value=night?.035:day?1:.5;
  }
  const c=new V(...center);
  if(this.terrain!==t||!this.floor||this.sx!==t?.sx||this.sy!==t?.sy){
   if(this.floor){
    scene.remove(this.floor);this.floor.geometry.dispose();let a=this.floor.material;a.map?.dispose();a.normalMap?.dispose();a.dispose()
   }
   if(this.terrain?._images&&this.terrain!==t){for(let tx of Object.values(this.terrain._images))tx.dispose();delete this.terrain._images}
   this.grid?.dispose();this.grid=null;
   const onGrid=!!(t?.grid||t?.course||t?.slate);
   scene.fog.density=onGrid?.00432:.00135;
   this.farSun.visible=onGrid;
   const width=onGrid?10:6;
   Object.assign(this.key.shadow.camera,{left:-width,right:width,top:width,bottom:-width,near:.2,far:90});this.key.shadow.camera.updateProjectionMatrix();
   this.probeOrigin=null;this.sx=t?.sx;this.sy=t?.sy;this.terrain=t;
   const g=t?terrainGeo(t,0,0):new T.PlaneGeometry(5000,5000);
   this.cx=this.cy=0;
   if(t?.grid)this.grid=gridScene(scene,t);
   if(t?.course)this.grid=require('./pad').drawPad(scene,t);
   const material=this.grid?.floor||rockMaterial(t);if(!t)material.map.repeat.set(1250,1250);
   this.floor=new T.Mesh(g,material);scene.add(this.floor);this.floor.castShadow=this.floor.receiveShadow=true;
  }
  if(t&&Math.max(Math.abs(c.x-this.cx),Math.abs(c.y-this.cy))>31*t.step){
   this.floor.geometry.dispose();this.cx=Math.round(c.x/t.step)*t.step;this.cy=Math.round(c.y/t.step)*t.step;this.floor.geometry=terrainGeo(t,this.cx,this.cy)
  }
  this.water.visible=!!t?.ocean;this.water.position.z=t?2-t.base:-5;
  wall=wall||0;this.barrier.visible=wall>0;this.barrier.position.set(0,-wall-.33,0);
  this.key.position.copy(c).addScaledVector(this.sun||sun,(t?.course||t?.grid)?43:20);this.key.target.position.copy(c);
  let yaw=new T.Euler().setFromQuaternion(this.motor.shell.quaternion,'ZYX').z;
  this.floor.material.userData.contact.value.set(c.z-(t?t.height(c.x,c.y):0)<.88?c.x:1e5,c.y,Math.cos(yaw),Math.sin(yaw));
  this.farSun.intensity=this.night?.04:this.dusk?.55:2.15;
  if(!this.probeOrigin||this.probeOrigin.distanceTo(c)>97||this.lastWall!==wall){
   this.probeOrigin=c.clone();this.lastWall=wall;
   const far=this.farSun;
   far.position.copy(c).addScaledVector(this.sun||sun,330);far.target.position.copy(c);far.shadow.needsUpdate=true;
   this.cockpit.mount.visible=false;this.lamps.forEach(l=>l.visible=false);this.motor.shell.visible=false;this.motor.rims.forEach(o=>o.visible=false);
   scene.environment=this.sky.texture;scene.environmentIntensity=.68;
   this.cube.position.copy(c);this.cube.position.z+=.77;
   this.cube.update(r,scene);scene.environment=this.probe.texture;scene.environmentIntensity=this.night?.28:this.dusk?.29:.39;
   if(t?.grid||t?.course||t?.slate){this.floor.material.envMapIntensity=.51;this.motor.shell.children.forEach(o=>{if(o.material?.clearcoat)o.material.envMapIntensity=1.94})}
   this.motor.shell.visible=true;this.motor.rims.forEach((o,i)=>o.visible=i<m.wheels.length)
  }
  this.cockpit.mount.visible=!!view.driver||detailed;
  this.lamps.forEach((light,i)=>{
   light.visible=!!sim?.lights&&!(sim.state[20]&(1<<(9-i)));
   if(light.visible){
    const shell=this.motor.shell;
    const [x,y,z]=vehicle.lightOrigin||[.73,-2.31,.807];
    light.position.set(i?x:-x,y,z).applyQuaternion(shell.quaternion).add(shell.position);
    light.target.position.set(i?.24:-.24,-10,-.78).applyQuaternion(shell.quaternion).add(light.position)
   }
  });
  this.effects.update(sim,this.motor);
  let az=view.az,el=view.el;
  if(view.chase){az=yaw+Math.PI;el=.225;view.liveAz=az}
  
  cam.aspect=w/h;cam.up.set(0,0,1);cam.fov=view.driver?Math.max(62,Math.min(97,78/cam.aspect)):view.fov||32;cam.clearViewOffset();cam.updateProjectionMatrix();if(view.offset)cam.setViewOffset(w,h,-view.offset*w,0,w,h);
  if(view.driver){
    this.cockpit.camera(cam,view);
    r.render(scene,cam);return r.domElement
  }
  let dist=Math.max(8.48,10.5/cam.aspect)/view.zoom;
  const target=c.clone();target.z+=view.lift??.39;
  const tangent=new V(Math.cos(az),Math.sin(az),0);target.addScaledVector(tangent,.16/view.zoom);
  let dir=new V(Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el),Math.sin(el));
  cam.position.copy(target).addScaledVector(dir,dist);
  if(t)cam.position.z=Math.max(cam.position.z,t.height(cam.position.x,cam.position.y)+.21);
  if(wall>0&&cam.position.y< -wall+.20&&cam.position.z<2.15)cam.position.y=-wall+.20;
  cam.lookAt(target);r.render(scene,cam);return r.domElement
 }
}
