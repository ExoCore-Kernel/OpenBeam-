const T=require('three'),V=T.Vector3;
const rest=(m,i)=>new V(...m.nodes[i].p);
// Read the original centreline and the two tread rings, including rim offset.
// The procedural wheel has a 305 mm radius and 102 mm half-width before scaling.
function dimensions(m,w){
 const [i,j,k,n,,,radius]=w.record;
 const a=rest(m,i),b=rest(m,j),axis=a.clone().sub(b).normalize(),mid=a.lerp(b,.5);
 const z1=rest(m,k+n).sub(mid).dot(axis),z2=rest(m,k+2*n).sub(mid).dot(axis);
 const half=Math.abs(z1-z2)*.5,offset=(z1+z2)*.5;
 const sign=mid.clone().addScaledVector(axis,offset).x*axis.x<0?-1:1;
 return {i,j,k,n,radius,half,offset,sign,center:new V(),axis:new V()};
}
function place(w,r,pose,inv){
 const at=i=>new V().fromArray(pose,6*i);
 let a=at(w.i),b=at(w.j),x=a.clone().sub(b).normalize();
 const c=a.lerp(b,.5).addScaledVector(x,w.offset);
 // Follow the actual rim if its attachment to the axle tears away.
 const ra=new V(),rb=new V(),p=new V();
 for(let j=0;j<w.n;j++){
  ra.add(p.fromArray(pose,6*(w.k+j)));rb.add(p.fromArray(pose,6*(w.k+3*w.n+j)));
 }
 ra.multiplyScalar(1/w.n);rb.multiplyScalar(1/w.n);
 const rim=ra.clone().lerp(rb,.5);
 if(c.distanceToSquared(rim)>.06**2||x.lengthSq()<.5){
   c.copy(rim);x.subVectors(ra,rb).normalize()
 }
 if(!x.lengthSq())x.set(1,0,0);
 x.multiplyScalar(w.sign);
 // Fit a full ring rather than letting one bent spoke control wheel roll.
 let y=new V(),side=new V();
 for(let j=0;j<w.n;j++){
   const theta=j*2*Math.PI/w.n;
   p.fromArray(pose,6*(w.k+j)).sub(ra);
   y.addScaledVector(p,Math.cos(theta));side.addScaledVector(p,Math.sin(theta));
 }
 y.addScaledVector(side.cross(x),w.sign);
 let z=new V().crossVectors(x,y).normalize();
 if(z.lengthSq()<1e-8)z.crossVectors(x,Math.abs(x.z)<.98?new V(0,0,1):new V(0,1,0)).normalize();
 y.crossVectors(z,x);
 r.position.copy(c);r.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
 r.scale.set(w.half/.102,w.radius/.305,w.radius/.305);
 w.center.copy(c).applyMatrix4(inv);w.axis.copy(x).transformDirection(inv);
}
// The soft shell interpolates between relatively widely spaced beam nodes.
// Constrain visual vertices against the oriented tyre in body coordinates,
// leaving the physical hub, steering angle and suspension travel untouched.
// Each pass starts from freshly deformed bind geometry, never the previous frame.
function clearWells(g,wheels){
 const v=g.attributes.position.array;
 let count=0;
 for(const w of wheels){
  if(w.detached)continue;
  const {x:cx,y:cy,z:cz}=w.center,{x:u,y:b,z:d}=w.axis;
  const width=w.half*1.13+.006,radius=w.radius+.008,limit=width*width+radius*radius;
  for(let k=0;k<v.length;k+=3){
   const x=v[k]-cx,y=v[k+1]-cy,z=v[k+2]-cz;
   if(x*x+y*y+z*z>=limit)continue;
   const dot=x*u+y*b+z*d,side=width-Math.abs(dot);
   if(side<=0)continue;
   const rx=x-dot*u,ry=y-dot*b,rz=z-dot*d,rr=rx*rx+ry*ry+rz*rz;
   if(rr>=radius*radius)continue;
   const r=Math.sqrt(rr),depth=radius-r;
   // Open the arch at the shoulder. Interior panels move inboard.
   if(r>.00001&&depth<side*(dot>0?2.3:1)){
     const q=depth/r;
     v[k]+=rx*q;v[k+1]+=ry*q;v[k+2]+=rz*q
   }else{
     const q=dot<0?-side:side;
     v[k]+=u*q;v[k+1]+=b*q;v[k+2]+=d*q
   }
   count++;
  }
 }
 return count
}
module.exports={dimensions,place,clearWells};
