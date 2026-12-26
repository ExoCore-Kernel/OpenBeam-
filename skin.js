// First recover the panel's swing, then interpolate residual deformation.
const T=require('three'),V=T.Vector3,M=T.Matrix4;
const zones={
 bonnet:[/^h\d/,'h1rr h1ll h5'],boot:[/^t\d/,'t1rr t1ll t4'],
 doorL:[/^(?:d|mi)\d+l$/,'d1l d7l d6l'],doorR:[/^(?:d|mi)\d+r$/,'d1r d7r d6r'],
 wingL:[/^fe\d+l$/,'fe1l fe7l fe11l'],wingR:[/^fe\d+r$/,'fe1r fe7r fe11r'],
 headL:[/^he\d+l+$/,'he1ll he1l he3ll'],headR:[/^he\d+r+$/,'he1rr he1r he3rr'],
 nose:[/^fb\d/,'fb1rr fb1ll fb4'],tailpanel:[/^rb\d/,'rb1rr rb1ll rb4'],
 engine:[/^e\d/,'e1l e1r e3l'],exhaust:[/^exh\d/,'exh0 exh1 exh3']
};
function basis(a,b,c){
 const u=b.clone().sub(a).normalize(),z=u.clone().cross(c.clone().sub(a)).normalize(),v=z.clone().cross(u);
 return new M().makeBasis(u,v,z).setPosition(a)
}
function bindPart(m,g,name){
 const [pat,pivots]=zones[name]||[];if(!pat)return null;
 const nodes=m.nodes.slice(0,m.base).map((n,i)=>({i,id:n.id,p:new V(...n.p),now:new V(),d:new V()})).filter(n=>pat.test(n.id));
 const a=pivots.split(' ').map(id=>nodes.find(n=>n.id===id));if(a.some(v=>!v))return null;
 const inverse=basis(...a.map(n=>n.p)).invert();
 const src=g.userData.bindPositions,dst=g.attributes.position.array,normals=g.attributes.normal.array,refNormals=g.userData.bindNormals;
 const n=Math.min(nodes.length,6),idx=new Uint16Array(src.length/3*n),weights=new Float32Array(idx.length),v=new V(),tmp=new V();
 const rot=new M(),normalMat=new T.Matrix3();
 for(let i=0;i<src.length;i+=3){
  v.fromArray(src,i);const list=nodes.map((k,j)=>[k.p.distanceToSquared(v),j]).sort((a,b)=>a[0]-b[0]);
  const start=i/3*n;let sum=0;
  for(let j=0;j<n;j++){idx[start+j]=list[j][1];sum+=weights[start+j]=1/(list[j][0]+.018)**1.45}
  for(let j=0;j<n;j++)weights[start+j]/=sum
 }
 const panel=['bonnet','doorL','doorR','boot'].indexOf(name);
 return (delta,status)=>{
  // A detached closure is its own body. Apply its displacement as a
  // rigid transform, keeping only small local dents on the moving part.
  const loose=panel>=0&&status?.[panel+4]===5;
  for(let k of nodes){
   k.now.fromArray(delta,3*k.i);
   if(!loose)k.now.clampLength(0,a.includes(k)&&k!==a[2] ? .66 : 2.95);
   k.now.add(k.p)
  }
  rot.copy(basis(...a.map(k=>k.now))).multiply(inverse);
  if(rot.determinant()<.1)rot.identity();
  normalMat.setFromMatrix4(rot);
  for(let k of nodes)k.d.copy(k.now).sub(tmp.copy(k.p).applyMatrix4(rot)).clampLength(0,.27);
  for(let i=0,b=0;i<src.length;i+=3){
    v.fromArray(src,i).applyMatrix4(rot);
    for(let j=0;j<n;j++,b++)v.addScaledVector(nodes[idx[b]].d,weights[b]);
    v.toArray(dst,i);tmp.fromArray(refNormals,i).applyMatrix3(normalMat).toArray(normals,i)
  }
  g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=true;
 };
}
module.exports={bindPart,zones};
