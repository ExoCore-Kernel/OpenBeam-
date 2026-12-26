const T=require('three'),{slide}=require('./damage');
const V=T.Vector3;
function clouds(){
 // Warp the alpha falloff with band-limited noise. No image files required.
 const b=new Uint8Array(128*128*4);
 let seed=4431;const rand=()=>((seed=seed*48271%2147483647)/2147483647);
 const f=Array.from({length:4096},rand),sample=(x,y)=>f[(x&63)+((y&63)<<6)];
 function noise(x,y){
   let u=Math.floor(x),v=Math.floor(y),a=x-u,d=y-v;
   a=a*a*(3-2*a);d=d*d*(3-2*d);
   return (sample(u,v)*(1-a)+sample(u+1,v)*a)*(1-d)+(sample(u,v+1)*(1-a)+sample(u+1,v+1)*a)*d
 }
 for(let j=0;j<128;j++)for(let i=0;i<128;i++){
   let x=i/64-1,y=j/64-1,r=Math.max(0,1-x*x-y*y),v=0;
   for(let n=2;n<=32;n*=2)v+=noise(x*n+9,y*n+8)*1.14/n;
   let a=Math.min(1,Math.max(0,(v-.16)*1.9))*r*r;
   let k=4*(i+128*j);b[k]=b[k+1]=b[k+2]=255;b[k+3]=a*255;
 }
 let t=new T.DataTexture(b,128,128);t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;
}
class Effects{
 constructor(scene){
  this.scene=scene;this.seed=143;this.tex=clouds();this.plumes=[];this.live=[];this.chips=[];
  this.trail=new Float32Array(1200*18);const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(this.trail,3));geo.setDrawRange(0,0);
  const rubber=new T.MeshBasicMaterial({color:0x171519,transparent:true,opacity:.60,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  rubber.forceSinglePass=true;this.marks=new T.Mesh(geo,rubber);this.marks.frustumCulled=false;scene.add(this.marks);
  this.chipMesh=new T.InstancedMesh(new T.TetrahedronGeometry(1),new T.MeshStandardMaterial({color:0xc1e6ed,metalness:.44,roughness:.16}),240);
  this.chipMesh.frustumCulled=false;this.chipMesh.count=0;scene.add(this.chipMesh);this.tmp=new T.Object3D()
 }
 random(){return (this.seed=this.seed*48271%2147483647)/2147483647}
 clear(sim){
  this.sim=sim;this.now=0;this.failed=0;this.tick=[0,0,0,0,0];this.prev=[];this.seed=143;
  this.live.forEach(p=>p.o.visible=false);this.live=[];this.chips=[];this.n=0;this.marks.geometry.setDrawRange(0,0)
 }
 puff(pos,v,size,density,time,kind){
  if(this.live.length>=142)return;
  let o=this.plumes.find(a=>!a.visible);
  if(!o){o=new T.Sprite(new T.SpriteMaterial({map:this.tex,depthWrite:false,transparent:true,toneMapped:false}));this.plumes.push(o);this.scene.add(o)}
  o.visible=true;o.position.copy(pos);o.material.rotation=this.random()*6.28;
  o.material.color.setHex(kind===2?0x424347:kind===1?0xd4d9db:0xe8ebed);
  this.live.push({o,v,size,density,time,age:0,spin:this.random()*2-1,kind});
 }
 strip(i,p){
  let a=this.prev[i];this.prev[i]=p;if(!a)return;
  let d=p.clone().sub(a),len=d.length();if(len<.028){this.prev[i]=a;return}if(len>3.8)return;
  let x=new V(-d.y,d.x,0).normalize().multiplyScalar(.091),k=(this.n++%1200)*18;
  for(let [pt,side] of [[a,1],[p,1],[a,-1],[a,-1],[p,1],[p,-1]]){
    this.trail[k++]=pt.x+side*x.x;this.trail[k++]=pt.y+side*x.y;this.trail[k++]=pt.z;
  }
  this.marks.geometry.setDrawRange(0,6*Math.min(this.n,1200));this.marks.geometry.attributes.position.needsUpdate=true;
 }
 update(sim,motor){
  if(!sim?.api)return;
  if(this.sim!==sim||this.now>sim.state[0])this.clear(sim);
  const s=sim.state,dt=Math.min(.1,s[0]-this.now),bits=s[20]|0,changed=bits&~this.failed;
  this.now=s[0];this.failed=bits;
  const r=()=>this.random(),at=(x,y,z)=>new V(x,y,z).applyQuaternion(motor.shell.quaternion).add(motor.shell.position);
  for(let i=0;i<Math.min(4,sim.model.wheels.length);i++){
    let k=slide(s,i),pivot=motor.rims[i].position,h=s[37+i*8];
    if(k<.105||s[7]<4&&Math.abs(s[32+i*8])*h<5){this.prev[i]=null;continue}
    // Only mark a load-bearing patch. A free-spinning airborne wheel has no sliding work.
    let p=pivot.clone();p.z-=h-.018;
    if(dt>0&&s[7]>9&&!(bits&1))this.strip(i,p);else if(s[7]<=9||(bits&1))this.prev[i]=null;
    this.tick[i]+=dt*(18+30*k);
    while(this.tick[i]>=1){
      this.tick[i]--;
      let q=p.clone().add(new V(r()*.18-.09,r()*.18-.09,.075+r()*.06));
      this.puff(q,new V((r()-.5)*.78+s[4]*.08,(r()-.5)*.78+s[5]*.08,.4+r()*.62),.39+r()*.26,.24+.21*k,.82+r()*.8,0);
    }
  }
  if(bits&3){
   this.tick[4]+=dt*((bits&1)?23:14);
   while(this.tick[4]>=1){
     this.tick[4]--;
     const dark=(bits&1)&&(!(bits&2)||r()<.53);
     this.puff(at(r()*.64-.32,-1.86+(r()-.5)*.48,1.09),new V(-.56-r()*.57,-.19-r()*.42,1.05+r()*.58),.3+r()*.28,dark?.51:.39,2.11+r()*1.21,dark?2:1)
   }
  }
  for(let [n,x,y,z] of [[2,0,-1.17,1.28],[3,.76,.23,1.04],[4,-.76,.23,1.04],[5,0,.42,1.26],[6,.68,.89,1.05],[7,-.68,.89,1.05],[8,.53,-2.18,.81],[9,-.53,-2.18,.81],[10,.55,2.35,.91],[11,-.55,2.35,.91]]){
   if(!(changed&(1<<n)))continue;
   for(let j=0;j<(n>=8?13:n===2?15:48)&&this.chips.length<240;j++){
    const sample=sim.model.nodes.findIndex(q=>q.glass&&require('./damage').mask(q.glass)===(1<<n));
    let o=sample<0?at(x+(r()-.5)*(x?.07:1.19),y+(r()-.5)*(n<8?.46:.07),z+r()*.19):
      new V().fromArray(sim.pose,sample*6).add(new V(r()*.22-.11,r()*.28-.14,r()*.16-.08));
    this.chips.push({pos:o,v:new V(x*2+4*r()-2,3*r()-1.5+Math.max(-3,s[5]*.24),3*r()-1),size:.008+.024*r(),age:0,phase:r()*6})
   }
  }
  this.live=this.live.filter(p=>{
   p.age+=dt;let f=p.age/p.time;if(f>=1){p.o.visible=false;return false}
   p.o.position.addScaledVector(p.v,dt);p.o.position.x+=.18*p.age*dt;
   p.o.material.rotation+=p.spin*dt;p.o.scale.setScalar(p.size+(p.kind?1.48:2.29)*Math.sqrt(p.age)*(.68+f));
   p.o.material.opacity=p.density*Math.min(1,.33+p.age*8)*(1-f)**1.65;return true
  });
  this.chips=this.chips.filter(p=>p.age<4);
  this.chips.forEach((p,i)=>{
    p.age+=dt;p.v.z-=9.81*dt;p.pos.addScaledVector(p.v,dt);
    if(p.pos.z<.011){p.pos.z=.011;p.v.z*= -.27;p.v.x*=.69;p.v.y*=.69}
    const obj=this.tmp;obj.position.copy(p.pos);obj.rotation.set(p.phase+Math.min(.88,p.age)*12,8*Math.min(.7,p.age),p.phase);obj.scale.set(p.size,p.size*.54,p.size*.13);obj.updateMatrix();
    this.chipMesh.setMatrixAt(i,obj.matrix)
  });this.chipMesh.count=this.chips.length;this.chipMesh.instanceMatrix.needsUpdate=true
 }
}
module.exports={Effects};
