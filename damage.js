// Relative motion of JBeam anchor pairs, invariant under chassis rotations.
// Panels have independent strain limits. These are DriveLab estimates.
const channels=['engine','radiator','windshield','left','right','rear','quarterL','quarterR','lampL','lampR','tailL','tailR'];
const labels=['Engine seized','Coolant leak','Windscreen cracked','Left glass','Right glass','Rear glass','Left quarter','Right quarter','Left headlamp','Right headlamp','Left taillight','Right taillight'];
const mask=name=>channels.includes(name)?1<<channels.indexOf(name):0;
function watch(sim){
 const m=sim.model,ix=Object.fromEntries(m.nodes.map((n,i)=>[n.id,i]));
 sim.sensors=0;
 function gauge(name,strain,...pairs){
  for(let pair of pairs){
   let [a,b]=pair.split(' ').map(k=>ix[k]);
   if(a!==undefined&&b!==undefined&&!sim.api.lab_watch(channels.indexOf(name),a,b,strain))sim.sensors|=mask(name)
  }
 }
 const defaults={engine:.16,radiator:.14,windshield:.021,left:.016,right:.016,rear:.022,quarterL:.02,quarterR:.02,lampL:.08,lampR:.08,tailL:.08,tailR:.08};
 // For ordinary JBeam imports use actual component groups. Avoid inventing
 // anchors when only a chassis or a single named point was imported.
 for(const name of channels){
   const entry=m.rig?.sensors?.[name];
   if(entry){gauge(name,...entry);continue}
   const parts=m.nodes.slice(0,m.base).filter(n=>n.groups?.some(g=>{
     const side=/(?:_|^)(?:fl|rl|l|left)(?:_|$)/i.test(g)?'L':/(?:_|^)(?:fr|rr|r|right)(?:_|$)/i.test(g)?'R':'';
     if(/radiator/i.test(g))return name==='radiator';
     if(/engine|motor_block/i.test(g))return name==='engine';
     if(/windshield|windscreen/i.test(g))return name==='windshield';
     if(/headlamp|headlight/i.test(g))return name==='lamp'+side;
     if(/taillamp|taillight/i.test(g))return name==='tail'+side;
     if(/glass|window/i.test(g))return name===(side==='L'?'left':side==='R'?'right':'rear');
     return false
   }));
   if(parts.length<2)continue;
   const far=a=>parts.reduce((best,b)=>Math.hypot(...a.p.map((x,k)=>x-b.p[k]))>Math.hypot(...a.p.map((x,k)=>x-best.p[k]))?b:best);
   const u=far(parts[0]),v=far(u),q=parts[Math.floor(parts.length/2)];
   gauge(name,defaults[name],u.id+' '+v.id,q.id+' '+far(q).id);
 }
 if(!['f5l','f5r','f6ll','f6rr'].every(n=>ix[n]!=null))return;
 gauge('engine',.142,'e4l f5l','e4r f5r','e2l f1l','e2r f1r','f12ll f5l','f12rr f5r');
 gauge('radiator',.095,'f15l f10ll','f15r f10rr','f15ll f13ll','f15rr f13rr');
 gauge('windshield',.015,'rf1r f6ll','rf1l f6rr','rf1l f6ll','rf1r f6rr','wi1 f6ll','wi1 f6rr');
 gauge('rear',.008,'rf4r q4l','rf4l q4r','rf4l q4l','rf4r q4r');
 for(let x of ['l','r']){
  const side=x.toUpperCase(),pair=(a,b)=>a+x+' '+b+x;
  gauge(x==='l'?'left':'right',.01,pair('d7','d12'),pair('d9','d11'),pair('d7','d11'),pair('d9','d12'));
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
