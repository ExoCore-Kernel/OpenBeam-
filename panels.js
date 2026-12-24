// Independent closures use two pivots, a lever, three frame points and a crush gauge.
const monster=[
 ['Bonnet',/^h\d/,'h1rr h1ll h5 ch60 ch59 ch3 ch59 fc21',-1,66,.137,'hoodlatch'],
 ['Left door',/^d\d+l$/,'d1l d7l d6l ch12 ch66 ch2 ch66 ch95',-1,64,.076,'doorlatch_L'],
 ['Right door',/^d\d+r$/,'d1r d7r d6r ch10 ch65 ch4 ch65 ch96',1,64,.076,'doorlatch_R'],
 ['Boot',/^t\d/,'t1rr t1ll t4 bc3 bc1 ch26 ch29 bc7',1,76,.098,'trunklatch']
];
const defs=[
 ['Bonnet',/^h\d/,'h1rr h1ll h5 f6rr f6ll f1ll f15 f5l',-1,66,.136,'hoodlatch'],
 ['Left door',/^(?:d|mi)\d+l$/,'d1l d7l d6l f1ll f6ll f1rr f5ll f3ll',-1,64,.076,'doorlatch_L'],
 ['Right door',/^(?:d|mi)\d+r$/,'d1r d7r d6r f1rr f6rr f1ll f5rr f3rr',1,64,.076,'doorlatch_R'],
 ['Boot',/^t\d/,'t1rr t1ll t4 tb1r tb1l r5ll r7 r5',1,76,.098,'trunklatch']
];
function attach(sim){
 const m=sim.model,a=sim.api;
 sim.panelData=new Float32Array(a.memory.buffer,a.lab_panel_status(),12);sim.panels=0;
 if(m.model!=='coupe'&&m.model!=='rm_monster')return;
 const ix=new Map(m.nodes.map((n,i)=>[n.id,i])),buf=new Float32Array(a.memory.buffer,a.lab_buffer(),64);
 (m.model==='rm_monster'?monster:defs).forEach(([,pat,anchors,sign,limit,crush,group],i)=>{
  const nodes=m.nodes.flatMap((n,j)=>pat.test(n.id)?[j]:[]),refs=anchors.split(' ').map(n=>ix.get(n));
  if(nodes.length<3||nodes.length>50||refs.some(j=>j==null))return;
  buf.fill(0);buf.set([...refs,sign,limit*Math.PI/180,crush,(m.groups||[]).indexOf(group)+1,nodes.length,...nodes]);
  if(!a.lab_panel(i))sim.panels|=(1<<i)
 });
}
module.exports={attach,defs};
