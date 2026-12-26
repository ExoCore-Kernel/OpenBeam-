// A physical instrument cluster in the same coordinate system as the seat.
// The canvas is a live texture on the dashboard, also visible through the glass.
const T=require('three'),V=T.Vector3;
class Cockpit{
 constructor(scene){
  this.mount=new T.Group();scene.add(this.mount);
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=308;
  this.ctx=canvas.getContext('2d');this.map=new T.CanvasTexture(canvas);
  this.map.colorSpace=T.SRGBColorSpace;this.map.anisotropy=4;
  const display=new T.Mesh(new T.PlaneGeometry(.392,.126),new T.MeshBasicMaterial({map:this.map,toneMapped:false}));
  this.screen=new T.Group();this.mount.add(this.screen);
  const bezel=new T.Mesh(new T.BoxGeometry(.412,.145,.052),new T.MeshStandardMaterial({color:0x12171e,roughness:.65}));
  bezel.position.z=-.027;this.screen.add(bezel,display);
  this.screen.scale.setScalar(.74);
  this.screen.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new V(-1,0,0),new V(0,-.36,.933),new V(0,.933,.36)));
  this.eye=new V();
 }
 update(sim,car,view){
  const s=sim.state,c=this.ctx;
  this.mount.position.copy(car.shell.position);this.mount.quaternion.copy(car.shell.quaternion);
  this.eye.copy(car.seat);
  this.screen.position.copy(this.eye).add(new V(0,-.61,-.29));
  const v=Math.round(s[7]),gear=s[9]<0?'R':s[9]||'N',rpm=Math.round(s[8]),max=sim.model.engine.max||8000;
  const temp=Math.round(s[21]),bits=s[20]|0;
  const k=[v,gear,rpm,temp,bits,sim.lights,view.time,s[23]>.05].join('/');
  if(this.last===k)return;
  this.last=k;
  c.fillStyle='#060c13';c.fillRect(0,0,960,308);
  const text=(label,x,y,size,color='#f6fbff',align='center')=>{
   c.textAlign=align;c.font='bold '+size+'px Road, sans-serif';c.fillStyle=color;c.fillText(label,x,y);
  };
  for(let j=0;j<40;j++){
    c.fillStyle=j>=40*rpm/max?'#23303a':j>=34?'#ff4627':j>=26?'#ff9c30':'#41dae4';
    c.fillRect(28+j*22.75,26,18,26)
  }
  const blue='#72dae8',orange='#ff8b3d',grey='#abbdcc';
  text(gear,119,211,119,orange);text('GEAR',120,263,26,grey);
  text(v,419,218,171);text('KM/H',419,269,27,grey);
  c.fillStyle='#253545';c.fillRect(214,86,3,178);c.fillRect(612,86,3,178);
  text(rpm+' RPM',657,133,44,'#f4f8fa','left');
  text(temp+' °C',657,199,43,temp>104?'#ff5129':blue,'left');
  text(bits&1?'ENGINE':bits&2?'COOLANT':s[23]>.05?'BRAKE':sim.lights?'LIGHTS ON':'OPENBEAM',657,263,30,bits&3?'#ff4c34':sim.lights?blue:grey,'left');
  this.map.needsUpdate=true;
 }
 camera(cam,view){
  cam.up.set(0,0,1).applyQuaternion(this.mount.quaternion);
  cam.position.copy(this.eye).applyQuaternion(this.mount.quaternion).add(this.mount.position);
  const yaw=view.headYaw||0,pitch=(view.headPitch||0)-.112;
  const dir=new V(-Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)).applyQuaternion(this.mount.quaternion);
  cam.lookAt(dir.add(cam.position));
 }
}
module.exports={Cockpit};
