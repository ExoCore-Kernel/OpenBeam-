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
 if(!pos.every(Number.isFinite)||!col.every(Number.isFinite))throw Error('Invalid mesh data');
 return {pos:new Float32Array(pos),uv:new Float32Array(uv),col:new Float32Array(col)}
}
async function gridMap(map,list,objects){
 const index=new Map(list.map(e=>[e.name.toLowerCase(),e])),cache=new Map(),parts=[],faces=[];
 let missed=0,used=0,instances=0,verts=0;
 const records=objects.filter(o=>/\/(?:gm_|rock_faces_)[^/]+\.dae$/i.test(o.shapeName)&&!o.hidden&&!/gm_ground\.dae$/i.test(o.shapeName));
 const priority=o=>/rock_faces/i.test(o.shapeName)?2:Number(/oval|track|loop/i.test(o.shapeName));
 records.sort((a,b)=>priority(a)-priority(b));
 for(const item of records){
  let path=item.shapeName.toLowerCase().replace(/^\//,''),file=index.get(path);if(!file){missed++;continue}
  if(!cache.has(path)){
   used+=file.raw;
   if(used>64000000||file.raw>10000000){missed++;continue}
   try{cache.set(path,mesh(await file.text()))}catch(e){console.warn('Skipped',path,e.message);cache.set(path,null)}
  }
  const model=cache.get(path);
  if(!model?.pos.length||!Array.isArray(item.position)||verts+model.pos.length>6500000){missed++;continue}
  let R=item.rotationMatrix||[1,0,0,0,1,0,0,0,1],S=item.scale||[1,1,1];
  const m=new Matrix4().fromArray([R[0],R[1],R[2],0,R[3],R[4],R[5],0,R[6],R[7],R[8],0,...item.position,1]).scale(new Vector3(...S));
  if(!m.elements.every(Number.isFinite)){missed++;continue}
  const p=model.pos.slice(),v=new Vector3();for(let i=0;i<p.length;i+=3)v.fromArray(p,i).applyMatrix4(m).toArray(p,i);
  let bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=0;i<p.length;i++){let j=i%3;bounds[j]=Math.min(bounds[j],p[i]);bounds[j+3]=Math.max(bounds[j+3],p[i])}
  parts.push({p,uv:model.uv,bounds,path});verts+=p.length;instances++;
  if(item.collisionType==='None')continue;
  const c=model.col.length?model.col:model.pos,ab=new Vector3(),ac=new Vector3(),a=new Vector3();
  for(let i=0;i<c.length&&faces.length<245760;i+=9){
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
 map.grid={parts,tex,missed,faces:faces.length,instances};
 map.details+=' · '+instances+' static shapes · '+faces.length.toLocaleString()+' collision triangles';
 map.localOrigin=()=>[map.sx*map.step+map.position[0],map.sy*map.step+map.position[1],map.base+map.position[2]];
 map.collider=()=>{
  const [x,y,z]=map.localOrigin();
  return faces.map(f=>[f[0]-x,f[1]-y,f[2]-z,f[3]-x,f[4]-y,f[5]-z,f[6]-x,f[7]-y,f[8]-z,1])
 };
 const posts=[[3,76,'Jump lane'],[-21,-122,'High ramp'],[7,68,'Low ramp'],[48,-19,'South jump'],[90,388,'North ramp']];
 if(parts.some(p=>p.path.endsWith('gm_ramp_01.dae'))){
  map.spawns.unshift(...posts.map(([x,y,name])=>({name:'GridMap · '+name,x:Math.round((x-map.position[0])/map.step),y:Math.round((y-map.position[1])/map.step)})).filter(p=>map.sample(p.x,p.y)>-1e6))
 }
}
module.exports={gridMap};
