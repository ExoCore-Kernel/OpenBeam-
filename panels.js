// Independent closures use two pivots, a lever, three frame points and a crush gauge.
const defs=[
 ['Bonnet',/^h\d/,'h1rr h1ll h5 f6rr f6ll f1ll f15 f5l',-1,66,.136,'hoodlatch'],
 ['Left door',/^(?:d|mi)\d+l$/,'d1l d7l d6l f1ll f6ll f1rr f5ll f3ll',-1,64,.076,'doorlatch_L'],
 ['Right door',/^(?:d|mi)\d+r$/,'d1r d7r d6r f1rr f6rr f1ll f5rr f3rr',1,64,.076,'doorlatch_R'],
 ['Boot',/^t\d/,'t1rr t1ll t4 tb1r tb1l r5ll r7 r5',1,76,.098,'trunklatch']
];
function attach(sim){
 const m=sim.model,a=sim.api;
 sim.panelData=new Float32Array(a.memory.buffer,a.lab_panel_status(),12);sim.panels=0;

 const ix=new Map(m.nodes.map((n,i)=>[n.id,i])),buf=new Float32Array(a.memory.buffer,a.lab_buffer(),64);
 defs.forEach(([,pat,...legacy],i)=>{
  const [anchors,sign,limit,crush,group,list]=m.rig?.panels?.[i]||legacy;
  const nodes=list?list.map(id=>ix.get(id)):m.nodes.flatMap((n,j)=>pat.test(n.id)?[j]:[]);
  if(nodes.some(k=>k==null))return;
  const refs=anchors.split(' ').map(n=>ix.get(n));
  if(refs.length!==8)return;
  if(nodes.length<3||nodes.length>50||refs.some(j=>j==null))return;
  buf.fill(0);buf.set([...refs,sign,limit*Math.PI/180,crush,(m.groups||[]).indexOf(group)+1,nodes.length,...nodes]);
  if(!a.lab_panel(i))sim.panels|=(1<<i)
 });
}
module.exports={attach,defs};
