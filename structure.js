// Shared scene adapter for vehicles without a packed body mesh.
const T=require('three')
import {wheel} from './motor'
import {dimensions,place} from './well'
const V=T.Vector3;
export class Structure{
 constructor(scene){
  this.scene=scene;this.shell=new T.Group();scene.add(this.shell);
  this.rims=[];this.seat=new V();
 }
 setup(m){
  this.m=m;
  for(const o of [...this.shell.children]){this.shell.remove(o);o.geometry.dispose();o.material.dispose()}
  this.wells=m.wheels.map(w=>dimensions(m,w));
  while(this.rims.length<this.wells.length){const r=wheel();this.rims.push(r);this.scene.add(r)}
  this.body=m.nodes.slice(0,m.base);
  const pts=this.body.map(n=>new V(...n.p)),box=new T.Box3().setFromPoints(pts),size=box.getSize(new V()),mid=box.getCenter(new V());
  const nearest=p=>pts.reduce((i,q,j)=>q.distanceToSquared(p)<pts[i].distanceToSquared(p)?j:i,0);
  const ref=m.rig?.ref;
  this.refs=ref||[nearest(mid),nearest(mid.clone().add(new V(.38*size.x,0,0))),nearest(mid.clone().add(new V(0,.34*size.y,0)))];
  const frame=(a,b,c)=>{
   const x=b.clone().sub(a).normalize(),z=x.clone().cross(c.clone().sub(a)).normalize();
   if(z.lengthSq()<.5)return new T.Matrix4().setPosition(a);
   return new T.Matrix4().makeBasis(x,z.clone().cross(x),z).setPosition(a)
  };
  this.frame=frame;this.inverse=frame(...this.refs.map(i=>pts[i])).invert();
  this.seat.fromArray(m.rig?.seat||pts[m.rig?.eye]?.toArray()||[mid.x+size.x*.175,mid.y-.04*size.y,box.max.z-size.z*.16]);
  this.lightOrigin=[.31*size.x,box.min.y-.05,box.min.z+.41*size.z];
  this.vertices=new T.BufferAttribute(new Float32Array(3*m.base),3);
  this.beams=m.beams.map(([a,b],i)=>[a,b,i]).filter(([a,b])=>a<m.base&&b<m.base);
  this.faces=m.tris.filter(t=>t[5]<0&&t[3]&&t.slice(0,3).every(i=>i<m.base));
  const geo=n=>{const g=new T.BufferGeometry();g.setAttribute('position',this.vertices);g.setIndex(new T.BufferAttribute(new Uint16Array(n),1));return g};
  this.bodyMesh=new T.Mesh(geo(this.faces.length*3),new T.MeshStandardMaterial({color:0xb93330,metalness:.33,roughness:.46,flatShading:true,side:T.DoubleSide}));
  this.links=new T.LineSegments(geo(this.beams.length*2),new T.LineBasicMaterial({color:0xa6cedf,transparent:true,opacity:.42}));
  this.links.frustumCulled=this.bodyMesh.frustumCulled=false;
  this.bodyMesh.castShadow=this.bodyMesh.receiveShadow=true;this.shell.add(this.bodyMesh,this.links);
  this.lastDamage=-1;
 }
 update(m,pose,sim,view){
  if(this.m!==m)this.setup(m);
  const tf=this.frame(...this.refs.map(i=>new V().fromArray(pose,6*i))).multiply(this.inverse);
  tf.decompose(this.shell.position,this.shell.quaternion,this.shell.scale);tf.invert();
  const p=new V();
  for(let i=0;i<m.base;i++){p.fromArray(pose,6*i).applyMatrix4(tf);p.toArray(this.vertices.array,i*3)}
  this.vertices.needsUpdate=true;
  if(this.lastDamage!==sim.state[10]){
   let n=0,k=0;
   for(const [a,b,i] of this.beams)if(!sim.broken[i]){this.links.geometry.index.array[n++]=a;this.links.geometry.index.array[n++]=b}
   for(const t of this.faces)if(!t.slice(6,9).some(i=>i>=0&&sim.broken[i]))for(let i=0;i<3;i++)this.bodyMesh.geometry.index.array[k++]=t[i];
   for(const [o,count] of [[this.bodyMesh,k],[this.links,n]]){o.geometry.index.needsUpdate=true;o.geometry.setDrawRange(0,count)}
   this.lastDamage=sim.state[10]
  }
  this.bodyMesh.visible=!view.driver;this.links.visible=!view.driver;
  this.wells.forEach((w,i)=>place(w,this.rims[i],pose,tf));
 }
}
