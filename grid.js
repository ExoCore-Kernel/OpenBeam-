'use strict';
// Static Z-up COLLADA instances. Read numeric geometry only, no effects, scripts or external references.
const {Matrix4,Vector3}=require('three');
const nums=e=>(e?.textContent||'').trim().split(/\s+/).map(Number);
const all=(e,k)=>Array.from(e.getElementsByTagName(k));
function mesh(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('External XML features disabled');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 const root=all(doc,'visual_scene')[0];if(!root)throw Error('No visual scene');
 const lookup=new Map(all(doc,'geometry').map(g=>['#'+g.getAttribute('id'),g]));
 const pos=[],uv=[],col=[];
 for(const n of all(root,'node')){
  const id=n.getAttribute('name')||n.getAttribute('id')||'';
  if(/^rock_faces_/i.test(id)&&!/_a(?:100|70)$/.test(id))continue;
  if(/^(?:untitled|bounds|bb_|camera|lamp)/i.test(id))continue;
  const inst=all(n,'instance_geometry').find(o=>o.parentNode===n);
  if(!inst)continue;
  const g=lookup.get(inst.getAttribute('url')); if(!g)continue;
  const collision=/^(col|collision)/i.test(id),out=collision?col:pos;
  let mat=new Matrix4(),branch=[];
  for(let e=n;e&&e!==root;e=e.parentNode)branch.unshift(e);
  for(const e of branch)for(let el of Array.from(e.childNodes)){
   if(el.nodeType!==1)continue;
   let key=el.localName;
   if(!['matrix','translate','rotate','scale'].includes(key))continue;
   let a=nums(el),m=new Matrix4();
   if(key==='matrix')m.fromArray(a).transpose();
   if(key==='translate')m.makeTranslation(...a);
   if(key==='rotate')m.makeRotationAxis(new Vector3(...a).normalize(),a[3]*Math.PI/180);
   if(key==='scale')m.makeScale(...a);
   mat.multiply(m);
  }
  const sources=new Map();
  for(let e of all(g,'source')){
   const v=all(e,'float_array')[0];
   if(!v)continue;
   if(/-(?:normals|tangents|binormals)/i.test(e.getAttribute('id')))continue;
   sources.set('#'+e.getAttribute('id'),{a:nums(v),n:Number(all(e,'accessor')[0]?.getAttribute('stride'))||3});
  }
  for(let e of all(g,'vertices')){
   const p=all(e,'input').find(k=>k.getAttribute('semantic')==='POSITION');if(p)sources.set('#'+e.getAttribute('id'),sources.get(p.getAttribute('source')));
  }
  for(const list of [...all(g,'polylist'),...all(g,'triangles')]){
   const inputs=all(list,'input'),stride=1+Math.max(...inputs.map(e=>+e.getAttribute('offset')));
   const vert=inputs.find(e=>e.getAttribute('semantic')==='VERTEX'),tex=inputs.find(e=>e.getAttribute('semantic')==='TEXCOORD');
   const verts=sources.get(vert?.getAttribute('source')),st=sources.get(tex?.getAttribute('source'));
   if(!verts||stride<1||stride>32)continue;
   const els=nums(all(list,'p')[0]),cnt=all(list,'vcount')[0],counts=cnt?nums(cnt):Array(Math.floor(els.length/(3*stride))).fill(3);
   const ii=+vert.getAttribute('offset'),ti=+(tex?.getAttribute('offset')||0),vec=new Vector3();
   function emit(j){
    const o=els[j*stride+ii]*verts.n;
    vec.fromArray(verts.a,o).applyMatrix4(mat);
    out.push(vec.x,vec.y,vec.z);
    if(!collision){
     const t=els[j*stride+ti]*(st?.n||2);
     uv.push(st?st.a[t]:vec.x*.25,st?st.a[t+1]:vec.y*.25)
    }
   }
   let start=0;
   for(let k of counts){
    if(k<0||k>256||start+k>els.length/stride)throw Error('Invalid polygon count');
    for(let j=1;j<k-1;j++){emit(start);emit(start+j);emit(start+j+1)}
    start+=k;
   }
  }
 }
 if(!pos.every(Number.isFinite)||!col.every(Number.isFinite)||!uv.every(Number.isFinite))throw Error('Invalid mesh data');
 return {pos:new Float32Array(pos),uv:new Float32Array(uv),col:new Float32Array(col)}
}
// Archives may have an extra enclosing folder, or start inside levels/...
// Resolve only files in the selection. A short name must be unambiguous.
const clean=s=>s.trim().toLowerCase().replace(/\\/g,'/').replace(/\/{2,}/g,'/').replace(/^(?:\.\/|\/)+/,'').replace(/\.cdae$/,'.dae');
function shapeIndex(list){
 const exact=new Map(),short=new Map();
 const keys=p=>[p.match(/(?:^|\/)(levels\/.*)$/)?.[1],p.match(/(?:^|\/)(art\/.*)$/)?.[1],p.split('/').pop()].filter(Boolean);
 for(const file of list)if(/\.dae$/i.test(file.name)){
  const p=clean(file.name);exact.set(p,file);
  for(const k of keys(p))short.set(k,short.has(k)?null:file)
 }
 return p=>exact.get(p)||keys(p).map(k=>short.get(k)).find(Boolean)
}
function vector(value,n){
 const a=Array.isArray(value)?value.map(Number):String(value).trim().split(/[\s,]+/).map(Number);
 return a.length===n&&a.every(Number.isFinite)?a:null
}
function placement(item){
 const pos=vector(item.position??[0,0,0],3),scale=vector(item.scale??[1,1,1],3),m=new Matrix4();
 if(!pos||!scale)return;
 if(item.rotationMatrix!=null){
  const r=vector(item.rotationMatrix,9);if(!r)return;
  m.fromArray([r[0],r[1],r[2],0,r[3],r[4],r[5],0,r[6],r[7],r[8],0,0,0,0,1]);
 }else if(item.rotation!=null){
  const r=vector(item.rotation,4);if(!r)return;
  if(r[3])m.makeRotationAxis(new Vector3(...r).normalize(),r[3]*Math.PI/180);
 }
 return m.setPosition(...pos).scale(new Vector3(...scale))
}
async function gridMap(map,list,objects){
 const resolve=shapeIndex(list),cache=new Map(),parts=[],faces=[];
 let missed=0,used=0,instances=0,verts=0;
 const records=objects.filter(o=>/\.c?dae$/i.test(o.shapeName)&&!/^(true|1)$/i.test(o.hidden)&&!/(?:gm_ground\.c?dae$|[\\/](?:trees|groundcover)[\\/])/i.test(o.shapeName));
 const priority=o=>/rock_faces/i.test(o.shapeName)?2:Number(/oval|track|loop/i.test(o.shapeName));
 records.sort((a,b)=>priority(a)-priority(b));
 for(const item of records){
  const file=resolve(clean(item.shapeName)),m=placement(item);
  if(!file||!m){missed++;continue}
  const path=clean(file.name);
  if(!cache.has(path)){
   if(used+file.raw>64000000||file.raw>10000000){cache.set(path,null);missed++;continue}
   used+=file.raw;
   try{cache.set(path,mesh(await file.text()))}catch(e){console.warn('Skipped',path,e.message);cache.set(path,null)}
  }
  const model=cache.get(path);
  if(!model?.pos.length||verts+model.pos.length>6500000){missed++;continue}
  const p=model.pos.slice(),v=new Vector3();for(let i=0;i<p.length;i+=3)v.fromArray(p,i).applyMatrix4(m).toArray(p,i);
  let bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=0;i<p.length;i++){let j=i%3;bounds[j]=Math.min(bounds[j],p[i]);bounds[j+3]=Math.max(bounds[j+3],p[i])}
  const c=/^none$/i.test(item.collisionType)?null:model.col.length?model.col:model.pos;
  if(c&&faces.length+c.length/9>245760){missed++;continue}
  parts.push({p,uv:model.uv,bounds,path});verts+=p.length;instances++;
  if(!c)continue;
  const ab=new Vector3(),ac=new Vector3(),a=new Vector3();
  for(let i=0;i<c.length;i+=9){
   a.fromArray(c,i).applyMatrix4(m);ab.fromArray(c,i+3).applyMatrix4(m);ac.fromArray(c,i+6).applyMatrix4(m);
   const row=[a.x,a.y,a.z,ab.x,ab.y,ab.z,ac.x,ac.y,ac.z,1];
   if(ab.sub(a).cross(ac.sub(a)).lengthSq()>1e-10)faces.push(row)
  }
 }
 let tex={};
 for(const [id,name] of Object.entries({pavement:'hr_concrete_blocks_d',norm:'hr_concrete_blocks_n',grid:'grid_10_d',grid2:'grid_10_diff',block:'concrete-01_gm_d',bn:'concrete-01_gm_n2',macro:'gm_terrain_macro',sign:'gm_crashtestmarkings',stone:'rocks_01_a_d',
    dirt:'rockydirt-01-d',grass:'grass-01-d',rock:'rock-05-d',mud:'mud_1_d',sand:'sand-01-d',ice:'ice-01-d'})){
  const entry=list.find(e=>e.name.toLowerCase().endsWith('/'+name+'.dds'));
  if(entry&&entry.raw<8000000)try{tex[id]=await entry.data()}catch(e){missed++}
 }
 map.grid={parts,tex,missed,faces:faces.length,instances,records:records.length};
 map.details+=' · '+faces.length.toLocaleString()+' collision triangles';
 map.localOrigin=()=>[map.sx*map.step+map.position[0],map.sy*map.step+map.position[1],map.base+map.position[2]];
 map.collider=()=>{
  const [x,y,z]=map.localOrigin();
  return faces.map(f=>[f[0]-x,f[1]-y,f[2]-z,f[3]-x,f[4]-y,f[5]-z,f[6]-x,f[7]-y,f[8]-z,1])
 };
 const posts=[[3,76,'Jump lane'],[-21,-122,'High ramp'],[7,68,'Low ramp'],[48,-19,'South jump'],[90,388,'North ramp']];
 if(parts.some(p=>p.path.endsWith('gm_ramp_01.dae')&&p.bounds[0]<=3&&p.bounds[3]>=3&&p.bounds[1]<0&&p.bounds[4]>-15)){
  map.spawns.unshift(...posts.map(([x,y,name])=>({name:'GridMap · '+name,x:Math.round((x-map.position[0])/map.step),y:Math.round((y-map.position[1])/map.step)})).filter(p=>map.sample(p.x,p.y)>-1e6))
 }
}
module.exports={gridMap};
