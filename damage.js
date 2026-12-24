// Relative motion of JBeam anchor pairs, invariant under chassis rotations.
// Panels have independent strain limits. These are DriveLab estimates.
const channels=['engine','radiator','windshield','left','right','rear','quarterL','quarterR','lampL','lampR','tailL','tailR'];
const labels=['Engine seized','Coolant leak','Windscreen cracked','Left glass','Right glass','Rear glass','Left quarter','Right quarter','Left headlamp','Right headlamp','Left taillight','Right taillight'];
const mask=name=>1<<channels.indexOf(name);
function watch(sim){
 const m=sim.model,ix=Object.fromEntries(m.nodes.map((n,i)=>[n.id,i]));
 if(m.model!=='coupe'&&m.model!=='rm_monster')return;
 function gauge(name,strain,...pairs){
  for(let pair of pairs){
   let [a,b]=pair.split(' ').map(k=>ix[k]);
   if(a!==undefined&&b!==undefined)sim.api.lab_watch(channels.indexOf(name),a,b,strain)
  }
 }
 if(m.model==='rm_monster'){
  gauge('engine',.211,'fc21 ch1','fc22 ch3');
  gauge('radiator',.154,'fc37 ch1','fc38 ch3');
  gauge('windshield',.017,'roofL fc19','roofR fc15','roofR fc11','roofL fc9');
  gauge('rear',.021,'bc1 bc6','bc3 bc5');
  for(const s of ['l','r']){
   gauge(s==='l'?'left':'right',.006,'d7'+s+' d12'+s,'d9'+s+' d6'+s);
  }
  gauge('lampL',.06,'fc34 ch59','fc26 ch68');
  gauge('lampR',.06,'fc33 ch60','fc25 ch67');
  gauge('tailL',.058,'bc28 ch35');gauge('tailR',.058,'bc29 ch36');
  return
 }
 gauge('engine',.142,'e4l f5l','e4r f5r','e2l f1l','e2r f1r','f12ll f5l','f12rr f5r');
 gauge('radiator',.095,'f15l f10ll','f15r f10rr','f15ll f13ll','f15rr f13rr');
 gauge('windshield',.0058,'rf1r f6ll','rf1l f6rr','rf1l f6ll','rf1r f6rr','wi1 f6ll','wi1 f6rr');
 gauge('rear',.008,'rf4r q4l','rf4l q4r','rf4l q4l','rf4r q4r');
 for(let x of ['l','r']){
  const side=x.toUpperCase(),pair=(a,b)=>a+x+' '+b+x;
  gauge(x==='l'?'left':'right',.00175,pair('d7','d12'),pair('d9','d11'),pair('d7','d11'),pair('d9','d12'));
  gauge('quarter'+side,.013,pair('q1','q3'),pair('p5','q3'),pair('q1','rf3'));
  gauge('lamp'+side,.088,pair('he2'+x,'f10'+x),pair('he3','f12'+x));
  gauge('tail'+side,.095,pair('q6','r7'+x),pair('q6','q4'));
 }
}
function slide(s,i){
 const kw=s[24+i],load=s[28+i];
 return load<140?0:Math.min(1,Math.max(0,(kw-load*.00125-1.5)/19))
}
module.exports={channels,labels,mask,watch,slide};
