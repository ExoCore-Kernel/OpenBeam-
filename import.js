'use strict';
const {inflateSync}=require('fflate');
const decode=new TextDecoder(), FMAX=3.4028234663852886e38;
const dict=()=>Object.create(null);
const finite=(v,d=0)=>Number.isFinite(+v)&&v!==null&&v!==''?+v:d;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const plus=(a,b)=>a.map((x,i)=>x+b[i]), minus=(a,b)=>a.map((x,i)=>x-b[i]);
const scale=(a,v)=>a.map(x=>x*v), cross=(a,b)=>a.map((x,i)=>a[(i+1)%3]*b[(i+2)%3]-a[(i+2)%3]*b[(i+1)%3]);
const norm=a=>Math.hypot(...a), unit=a=>scale(a,1/(norm(a)||1)), dist=(a,b)=>norm(minus(a,b));
const array=x=>x==null?[]:Array.isArray(x)?x:[x], obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const crcTable=Array.from({length:256},(_,j)=>{for(let i=0;i<8;i++)j=(j>>>1)^((j&1)?0xedb88320:0);return j});
function crc32(buf){let n=-1;for(const b of buf)n=(n>>>8)^crcTable[(n^b)&255];return (~n)>>>0}
// Read only selected text files, even for a large shared-parts ZIP.
async function entries(file,terrainArt=false){
  const read=async(p,n)=>{
    if(p<0||p+n>file.size)throw Error('Truncated ZIP');
    return new Uint8Array(await file.slice(p,p+n).arrayBuffer());
  };
  let len=Math.min(65557,file.size), end=await read(file.size-len,len), tail=new DataView(end.buffer);
  let p=end.length-22;
  for(;p>=0;p--)if(tail.getUint32(p,true)===0x06054b50&&p+22+tail.getUint16(p+20,true)===end.length)break;
  if(p<0)throw Error('Expected a ZIP file with a central directory');
  let n=tail.getUint16(p+10,true), size=tail.getUint32(p+12,true), start=tail.getUint32(p+16,true);
  if(n===65535||start===4294967295||size===4294967295){
    const off=file.size-len+p-20, loc=new DataView((await read(off,20)).buffer);
    if(loc.getUint32(0,true)!==0x07064b50)throw Error('Missing ZIP64 locator');
    const rec=new DataView((await read(Number(loc.getBigUint64(8,true)),56)).buffer);
    n=Number(rec.getBigUint64(32,true));size=Number(rec.getBigUint64(40,true));start=Number(rec.getBigUint64(48,true));
  }
  if(size>64*1024*1024||n>250000)throw Error('Archive index too large');
  const buf=await read(start,size), view=new DataView(buf.buffer);
  const u=i=>view.getUint16(i,true), v=i=>view.getUint32(i,true);
  let out=[];
  for(let i=0,j=0;j<n;j++){
    if(v(i)!==0x02014b50)throw Error('Invalid ZIP entry');
    let name=decode.decode(buf.subarray(i+46,i+46+u(i+28))).replace(/\\/g,'/');
    let flags=u(i+8), method=u(i+10), crc=v(i+16), compressed=v(i+20), raw=v(i+24), at=v(i+42);
    let extra=i+46+u(i+28), stop=extra+u(i+30);
    for(let k=extra;k+4<=stop;k+=4+u(k+2))if(u(k)===1){
      let q=k+4;function wide(x){if(x!==4294967295)return x;let a=Number(view.getBigUint64(q,true));q+=8;return a}
      raw=wide(raw);compressed=wide(compressed);at=wide(at);
    }
    i=stop+u(i+32);
    const art=terrainArt&&/\.(?:dae|dds)$/i.test(name);
    if((!art&&!/[.](?:jbeam|pc|json|lua|ter|mis)$/i.test(name))||/(^|\/)(__MACOSX|\.{1,2}\/|\._)/i.test(name))continue;
    out.push({name,raw,async text(){return decode.decode(await this.data())},async data(){
      if(flags&1||![0,8].includes(method)||raw>(name.toLowerCase().endsWith(".ter")?300000000:16777216)||compressed>300000000)throw Error('Unsupported archive entry '+name);
      const h=new DataView((await read(at,30)).buffer);
      if(h.getUint32(0,true)!==0x04034b50)throw Error('Bad ZIP member '+name);
      const data=await read(at+30+h.getUint16(26,true)+h.getUint16(28,true),compressed);
      const result=method===0?data:inflateSync(data,{out:new Uint8Array(raw)});
      if(result.length!==raw||crc32(result)!==crc)throw Error('ZIP checksum failed for '+name);
      return result
    }});
  }
  return out;
}
// JBeam's JSON dialect permits comments, trailing and missing commas.
function parse(s,{vehicle=false,config=false}={}){
  let p=0;const fail=msg=>{throw Error(msg+' at line '+s.slice(0,p).split('\n').length)};
  function space(){
    while(p<s.length){
      if(/[\s,\uFEFF]/.test(s[p]))p++;
      else if(s.startsWith('//',p)){p=s.indexOf('\n',p+2);if(p<0)p=s.length}
      else if(s.startsWith('/*',p)){const end=s.indexOf('*/',p+2);if(end<0)fail('Unfinished comment');p=end+2}
      else break;
    }
  }
  function atom(){
    let q=s[p],start=p;
    if(q==='"'||q==="'"){
      p++;while(p<s.length&&s[p]!==q){if(s[p]==='\\')p++;p++}
      if(p>=s.length)fail('Unfinished string');p++;
      let a=s.slice(start,p);
      if(q==='"')try{return JSON.parse(a)}catch{}
      return a.slice(1,-1).replace(/\\(["'\\])/g,'$1');
    }
    while(p<s.length&&!/[\s{}\[\],"':/]/.test(s[p]))p++;
    if(start===p)fail('Expected value');
    let t=s.slice(start,p);
    if(t==='true'||t==='false')return t==='true';
    if(t==='null')return null;
    return Number.isFinite(+t)?+t:t;
  }
  function val(depth){
    if(depth>96)fail('Too many nested objects');space();
    if(s[p]==='{'){
      p++;space();const out=dict();
      while(p<s.length&&s[p]!=='}'){
        let k=atom();space();if(s[p++]!==':')fail('Expected colon');out[k]=val(depth+1);space()
      }
      if(s[p++]!=='}')fail('Unclosed object');return out;
    }
    if(s[p]==='['){
      p++;space();let list=[];while(p<s.length&&s[p]!==']'){list.push(val(depth+1));space()}
      if(s[p++]!==']')fail('Unclosed array');return list;
    }
    return atom()
  }
  let root=val(0);space();
  // Some .pc files contain a legacy slot list followed by the current
  // configuration. Use the complete newer record, including its variables.
  if(config&&obj(root)&&s[p]==='{'){
    const next=val(0);
    if(!obj(next.parts))fail('Expected configuration parts');
    root=next;space()
  }
  // Some legacy JBeam and PC exporters append redundant closing braces.
  // Only tolerate these after parsing an entire, balanced vehicle object.
  if(vehicle&&obj(root))while(s[p]==='}'){p++;space()}
  if(p!==s.length)fail('Trailing data');
  return root
}
async function library(files){
  let db={parts:dict(),configs:dict(),models:dict(),info:dict(),notes:[],files:0,scripts:0}, total=0;
  for(const f of files){
    let data=/\.zip$/i.test(f.name)?await entries(f):[f];
    for(const e of data){
      const path=e.name.replace(/\\/g,'/'),match=path.match(/(?:^|\/)vehicles\/([^/]+)\//i);
      const car=match?match[1]:'', key=path.split('/').pop();
      if(/\.lua$/i.test(key)){db.scripts++;continue}
      if(!/\.(jbeam|pc)$/i.test(key)&&key!=='info.json')continue;
      total+=e.raw||e.size||0;if(total>150*1024*1024)throw Error('Too much vehicle text for this import');
      let x;
      try{x=parse(await e.text(),{vehicle:/\.(jbeam|pc)$/i.test(key),config:/\.pc$/i.test(key)})}catch(err){db.notes.push(key+' • '+err.message);continue}
      if(!obj(x)){db.notes.push('Skipped '+key);continue}
      if(/\.pc$/i.test(key)){db.configs[(car?car+'/':'')+key]={car,config:x};continue}
      if(key==='info.json'){db.info[car]=x;continue}
      db.files++;
      for(const [id,part] of Object.entries(x))if(obj(part)){
        if(db.parts[id])db.notes.push('Repeated part '+id+' • last definition used');
        db.parts[id]=part;
        if(array(part.slotType).includes('main'))db.models[id]=car||id;
      }
    }
  }
  if(!Object.keys(db.models).length){
    for(const [id,v] of Object.entries(db.parts))if(Array.isArray(v.nodes)&&!v.slotType)db.models[id]=id;
  }
  return db;
}
function configKeys(db,model){
  const c=db.models[model];return Object.keys(db.configs).filter(k=>!db.configs[k].car||db.configs[k].car===c).sort()
}
function defaultConfig(db,model){
  const c=db.models[model], d=db.info[c]?.default_pc;
  if(!d)return '';
  const file=String(d).replace(/\.pc$/i,'').toLowerCase()+'.pc';
  return configKeys(db,model).find(k=>k.split('/').pop().toLowerCase()===file)||''
}
function *rows(section,defaults=dict()){
  let head;
  if(!Array.isArray(section))return;
  for(const x of section){
    if(obj(x)){Object.assign(defaults,x);continue}
    if(!Array.isArray(x)||!x.length)continue;
    if(!head){head=x.map(k=>String(k).replace(/:$/,''));continue}
    const row=Object.assign(dict(),defaults);
    for(let i=0;i<x.length;i++){
      if(i<head.length&&!(obj(x[i])&&i===x.length-1&&i>=2&&/^(description|options|nodeArm|optional)$/i.test(head[i])))row[head[i]]=x[i];
      else if(obj(x[i]))Object.assign(row,x[i])
    }
    for(const k of Object.keys(row))if(k.endsWith(':'))row[k.slice(0,-1)]=row[k];
    if(!row.disable&&!row.disabled)yield row;
  }
}
// Evaluate only arithmetic, comparisons and named numeric functions. No eval or JS identifiers.
function expression(source,vars){
  const re=/\s*(\$\w+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|''|""|(?:math\.)?\w+|==|~=|<=|>=|[+\-*\/^%(),<>])/y;
  let a=[],i=0;
  while(i<source.length){re.lastIndex=i;let m=re.exec(source);if(!m||a.length>350)throw Error('token');i=re.lastIndex;a.push(m[1])}
  const op={'+':[3,(x,y)=>x+y],'-':[3,(x,y)=>x-y],'*':[4,(x,y)=>x*y],'/':[4,(x,y)=>x/y],'%':[4,(x,y)=>x%y],'^':[5,(x,y)=>x**y],
    '==':[2,(x,y)=>x===y],'~=':[2,(x,y)=>x!==y],'<=':[2,(x,y)=>x<=y],'>=':[2,(x,y)=>x>=y],'<':[2,(x,y)=>x<y],'>':[2,(x,y)=>x>y],
    and:[1,(x,y)=>x&&y],or:[0,(x,y)=>x||y]};
  const fn={case:(t,...ls)=>typeof t==='boolean'?ls[t?0:1]:ls[t]??ls.at(-1),clamp,round:Math.round,abs:Math.abs,min:Math.min,max:Math.max,
    sin:Math.sin,cos:Math.cos,tan:Math.tan,floor:Math.floor,ceil:Math.ceil,sqrt:Math.sqrt,pow:Math.pow,sign:Math.sign};
  i=0;
  function read(q=0){
    let t=a[i++],x;
    if(t==='-'||t==='+'){x=read(5);if(t==='-')x=-x}
    else if(t==='('){x=read();if(a[i++]!==')')throw Error('parenthesis')}
    else if(t?.startsWith('$'))x=vars[t]??null;
    else if(t==='nil')x=null;
    else if(t==='true'||t==='false')x=t==='true';
    else if(t==="''"||t==='""')x='';
    else if(Number.isFinite(+t))x=+t;
    else if(a[i++]==='('&&Object.hasOwn(fn,t.replace('math.',''))){
      let args=[];do{args.push(read())}while(a[i++]===',');
      if(a[i-1]!==')')throw Error('arguments');x=fn[t.replace('math.','')](...args)
    }else throw Error('unknown function');
    while(Object.hasOwn(op,a[i])&&op[a[i]][0]>=q){const k=a[i++], [rank,apply]=op[k];x=apply(x,read(rank+(k==='^'?0:1)))}
    return x;
  }
  let result=read();if(i!==a.length||typeof result==='number'&&!Number.isFinite(result))throw Error('invalid result');
  return result;
}
function assemble(db,model,config='',allow=true){
  if(!Object.hasOwn(db.models,model))throw Error('No main JBeam part for '+model);
  if(config&&!db.configs[config])throw Error('Unknown configuration '+config);
  const pc=db.configs[config]?.config||{}, chosen=pc.parts||pc, vars=Object.assign(dict(),pc.vars||{});
  const active=[], missing=new Set(), warnings=new Set(db.notes), seen=new Set(), wheelSlots=dict();
  let missingEngine=false;
  const warn=s=>warnings.add(s);
  function value(x,v=vars){
    if(x==='FLT_MAX')return FMAX;
    if(typeof x!=='string'||x[0]!=='$')return x;
    if(x.startsWith('$=')){
      try{return expression(x.slice(2).trim(),v)}catch{warn('Unsupported expression '+x);return null}
    }
    if(x in v)return v[x];warn('Undefined '+x);return null;
  }
  function visit(id,inherited,parents,depth=0){
    if(!id||id==='none')return;
    if(depth>64||active.length>3000)throw Error('Invalid parts tree');
    if(seen.has(id)){warn('Repeated or circular part '+id);return}
    const part=db.parts[id];if(!part){missing.add(id);return}
    seen.add(id);
    for(const row of rows(part.variables))if(!(row.name in vars))vars[row.name]=value(row.default);
    const loc=Object.assign(dict(),parents);
    for(const [name,x] of Object.entries(inherited.variables||{}))loc[name]=value(x,Object.assign(Object.create(vars),loc));
    const settings=Object.assign(dict(),inherited);
    active.push({id,part,settings,loc});
    for(const table of [part.slots,part.slots2]){
      for(const slot of rows(table)){
        const key=slot.name??slot.type??slot.slotType;if(!key)continue;
        let sub=chosen[key]??slot.default;
        if(obj(sub))sub=sub.chosenPart??sub.part??sub.name;
        if(sub&&sub!=='none'&&!db.parts[sub]&&/(^|_)engine$/i.test(key))missingEngine=true;
        let extras=Object.assign(dict(),settings);
        for(const k of Object.keys(slot))if(!['type','name','default','description','allowTypes','denyTypes'].includes(k))extras[k]=slot[k];
        const m=key.match(/^wheel_([FR])(?:_|$)/i);if(m)wheelSlots[m[1].toUpperCase()]={...extras,id:sub};
        if(sub&&sub!=='none'&&db.parts[sub]&&slot.allowTypes&&!array(slot.allowTypes).some(t=>array(db.parts[sub].slotType).includes(t)))warn('Slot type mismatch '+key);
        visit(sub,extras,loc,depth+1);
      }
    }
  }
  visit(model,dict(),dict());
  for(const [k,v] of Object.entries(pc.parts||{}))if(/^(?:wheel|tire|hubcap)_/i.test(k)&&typeof v==='string'&&v&&v!=='none'&&!db.parts[v])missing.add(v);
  if(!allow&&missing.size)throw Error('Missing parts • '+[...missing].join(', '));
  function section(name,global=false){
    let common=dict(),all=[];
    for(let {part,id,settings,loc} of active){
      let ctx=Object.assign(Object.create(vars),loc);
      for(const row of rows(part[name],global?common:dict())){
        let r=Object.assign(dict(),settings,row);r._part=id;
        for(let k of Object.keys(r))r[k]=value(r[k],ctx);
        all.push(r)
      }
    }
    return all;
  }
  const m={model,folder:db.models[model],config,active:active.map(t=>t.id),vars,missing:[...missing],nodes:[],beams:[],tris:[],wheels:[],bars:[],slides:[],act:[],notes:[],groups:[],skipped:dict()};
  // Vehicle-specific definitions belong to the imported part, never a folder name.
  const rig=db.parts[model]?.openBeam||{};
  m.rig={panels:[],sensors:dict()};
  if(Array.isArray(rig.seat)&&rig.seat.length===3&&rig.seat.every(Number.isFinite))m.rig.seat=rig.seat;
  for(const [k,v] of Object.entries(rig.sensors||{})){
   if(Array.isArray(v)&&v[0]>0&&v[0]<1&&v.slice(1).every(x=>typeof x==='string'))m.rig.sensors[k]=v.slice(0,11)
  }
  if(Array.isArray(rig.panels))for(const [i,row] of rig.panels.slice(0,4).entries()){
    if(Array.isArray(row)&&typeof row[0]==='string'&&row.slice(1,4).every(Number.isFinite)&&Array.isArray(row[5]))m.rig.panels[i]=row
  }
  let skip=k=>m.skipped[k]=(m.skipped[k]||0)+1;
  const ids=new Map(),wheelRows=[...section('pressureWheels',true),...section('wheels',true)];
  const xyz=(p)=>['x','y','z'].map(k=>finite(value(p?.[k])));
  function node(id,p,mass,mu,col=true,self=false,wheel=-1,kind=0,fixed=false){
    if(!p.every(Number.isFinite)||!(mass>0)||!Number.isFinite(mass))throw Error('Invalid node '+id);
    if(m.nodes.length>=4000)throw Error('Vehicle exceeds 4,000 nodes');
    const o={id,p,mass,mu,col:!!col,self:!!self,wheel,kind,fixed:!!fixed};
    if(ids.has(id)){let i=ids.get(id);m.nodes[i]=o;return i}
    let i=m.nodes.push(o)-1;ids.set(id,i);return i;
  }
  const rawNodes=section('nodes');
  rawNodes.sort((a,b)=>Number(!!b.fixed)-Number(!!a.fixed));
  for(const r of rawNodes){
    let p=[r.posX,r.posY,r.posZ].map(x=>finite(x,NaN));
    if(r.id==null||!p.every(Number.isFinite)){skip('nodes');continue}
    let off=xyz(r.nodeOffset), move=xyz(r.nodeMove);off[0]*=Math.sign(p[0]);
    const index=node(r.id,plus(plus(p,off),move),finite(r.nodeWeight,10),finite(r.frictionCoef,0.65),r.collision!==false&&r.staticCollision!==false,r.selfCollision===true,-1,0,r.fixed);
    const n=m.nodes[index];
    if(rig.glazing?.[r.id])n.glass=rig.glazing[r.id];
    n.groups=[r._part,...array(r.group)].filter(k=>typeof k==='string').slice(0,12);

  }
  if(!m.nodes.length)throw Error('No vehicle nodes found. Select the full vehicle ZIP and any required parts ZIPs together.'+(m.missing.length?' Missing '+m.missing[0]+'.':''));
  const camera=section('camerasInternal').find(r=>/driver/i.test(r.type||r.name||''));
  if(camera&&ids.has(camera.idCam||camera.idRef))m.rig.eye=ids.get(camera.idCam||camera.idRef);
  const ref=section('refNodes')[0];
  if(ref&&[ref.ref,ref.left,ref.back].every(v=>ids.has(v)))m.rig.ref=[ref.ref,ref.left,ref.back].map(v=>ids.get(v));
  m.fixed=m.nodes.filter(n=>n.fixed).length;
  for(let i=0;i<m.nodes.length;i++)if((i<m.fixed)!==m.nodes[i].fixed)throw Error('Conflicting fixed-node definitions');
  const links=new Map(),key=(a,b)=>Math.min(a,b)*4001+Math.max(a,b);
  const beamNames=new Map(), groups=new Map();
  function group(g){g=array(g).filter(Boolean)[0];if(!g)return 0;if(!groups.has(g))groups.set(g,groups.size+1);return groups.get(g)}
  function beam(a,b,r={},generated=false){
    if(a==null||b==null||a===b){skip(r.optional?'optional beams':'unresolved beams');return}
    const len=dist(m.nodes[a].p,m.nodes[b].p);if(len<1e-6){skip('zero length beams');return}
    let type=String(r.beamType||'NORMAL').replace(/[| ]/g,'').toUpperCase();
    const kinds={NORMAL:0,SUPPORT:1,BOUNDED:2,PRESSURED:3,PRESSURE:3,LBEAM:4,HYDRO:0,ANISOTROPIC:1};
    if(!Object.hasOwn(kinds,type)){warn('Skipped beam type '+type);skip('unknown type');return}
    let t=kinds[type], pivot=ids.get(r.id3??r.id3node??r.pivot)??-1;
    if(t===4&&pivot<0){skip('L-beam pivots');return}
    let n=(k,d)=>finite(r[k],d), d=n('beamDamp',100), rebound=n('beamDampRebound',d), spring=n('beamSpring',350000);
    let pre=n('beamPrecompression',1);
    if(Number.isFinite(r.precompressionRange))pre=1+r.precompressionRange/len;
    let limitD=n('beamLimitDamp',0), split=n('beamDampVelocitySplit',-1);
    const rec=[a,b,t,spring,d,n('dampCutoffHz',0),n('beamStrength',FMAX),n('beamDeform',FMAX),
      n('deformLimit',10),n('deformLimitExpansion',10),n('deformLimitStress',FMAX),pre,
      n('springExpansion',n('beamSpringExpansion',t===4?spring:0)),n('dampExpansion',n('beamDampExpansion',t===4?d:0)),
      n('transitionZone',0.01),Number.isFinite(r.longBoundRange)?-Math.abs(r.longBoundRange):n('beamLongBound',1),
      Number.isFinite(r.shortBoundRange)?-Math.abs(r.shortBoundRange):n('beamShortBound',1),n('beamLimitSpring',0),
      n('boundZone',n('beamLimitTransition',0.01)),split,n('beamDampVelocitySplitRebound',split),rebound,
      n('beamDampFast',d),n('beamDampReboundFast',rebound),limitD,n('beamLimitDampRebound',limitD),
      n('pressure',101325+n('pressurePSI',0)*6894.757),n('surface',1),n('volumeCoef',1),
      n('maxPressure',1e9),n('pressureLimit',1e9),pivot,group(r.breakGroup),n('beamPrecompressionTime',0),generated?1:0];
    const i=m.beams.push(rec)-1;if(i>=65534)throw Error('Too many beams');
    if(!links.has(key(a,b)))links.set(key(a,b),i);if(r.name)beamNames.set(r.name,i);
    return i;
  }
  // A partial archive often lacks the two spindle points contributed by each rim.
  // In preview mode only, use the slot offset and the surviving hub geometry.
  for(const w of wheelRows){
    if(ids.has(w.node1)&&ids.has(w.node2))continue;
    if(!allow)throw Error('Missing axle nodes '+w.name);
    const front=/F/i.test(w.name),side=/L/i.test(w.name)?1:-1, off=xyz(wheelSlots[front?'F':'R']?.nodeOffset);
    const ref=m.nodes[ids.get(w.nodeArm)]?.p;
    if(w.node1==null||w.node2==null||(!ref&&!off[1])){warn('No spindle geometry for '+w.name);continue}
    let x=side*(off[0]?0.53+off[0]:Math.abs(ref[0])+.055),y=off[1]||ref[1],z=off[2]||ref[2];
    if(!ids.has(w.node1))node(w.node1,[x+side*.065,y,z],3,.55,false);
    if(!ids.has(w.node2))node(w.node2,[x-side*.065,y,z],3,.55,false);
    warn('Estimated spindle geometry for '+w.name);
  }
  for(const r of section('beams'))beam(ids.get(r.id1),ids.get(r.id2),r);
  for(const h of section('hydros')){
    const i=beam(ids.get(h.id1),ids.get(h.id2),h);
    if(i!=null)m.act.push([i,finite(h.factor,.1),finite(h.inRate,1),finite(h.outRate,1),({throttle:1,brake:2,parkingbrake:3,steering:0})[h.inputSource]??(h.inputSource?4:0)])
  }
  for(const r of section('torsionbars')){
    const order=[r.id1,r.id4,r.id2,r.id3].map(id=>ids.get(id));
    if(order.some(i=>i==null)){skip('torsion bars');continue}
    const k=finite(r.spring), d=finite(r.damp);
    m.bars.push([...order,k,finite(r.spring2,k),d,finite(r.damp2,d),finite(r.strength,FMAX),finite(r.deform,FMAX)])
  }
  const rails=Object.assign(dict(),...active.map(q=>q.part.rails||{}));
  for(const r of section('slidenodes')){
    if(r.attached===false)continue;
    const path=rails[r.railName]?.['links:']||rails[r.railName]?.links||[], a=ids.get(r.id);
    let candidates=[];
    for(let j=1;j<path.length;j++){
      const b=ids.get(path[j-1]),c=ids.get(path[j]);
      if([a,b,c].some(x=>x==null)||a===b||a===c)continue;
      candidates.push([a,b,c,finite(r.spring,1e6),finite(r.tolerance),finite(r.strength,FMAX),+!!rails[r.railName].capped])
    }
    if(candidates.length!==1){skip('nonlinear or missing rails');continue}
    m.slides.push(candidates[0]);
  }
  for(const r of section('triangles')){
    const tri=[r.id1,r.id2,r.id3].map(x=>ids.get(x));
    if(new Set(tri).size<3||tri.includes(undefined)){skip('triangles');continue}
    m.tris.push([...tri,/NONCOLLIDABLE|NONCOLLISION|NONCOLLIDABLETYPE/.test(r.triangleType)?0:1,finite(r.dragCoef,0),-1,...tri.map((a,j)=>links.get(key(a,tri[(j+1)%3]))??-1)])
  }
  const profile=dict();
  for(const {part} of active)for(const [k,x] of Object.entries(part))if(obj(x)){
    let p=profile[k]??=dict();
    for(const [name,v] of Object.entries(x)){
      if(name.startsWith('$+'))p[name.slice(2)]=finite(p[name.slice(2)])+finite(value(v));
      else if(name.startsWith('$*'))p[name.slice(2)]=finite(p[name.slice(2)],1)*finite(value(v),1);
      else p[name]=Array.isArray(v)?v.map(y=>Array.isArray(y)?y.map(z=>value(z)):value(y)):value(v)
    }
  }
  const power=section('powertrain'),devices=new Map(power.map(p=>[p.name,p]));
  m.devices=power.map(x=>[x.type,x.name,x.inputName]);
  const eng=power.find(p=>p.type==='combustionEngine'||p.type==='electricMotor'), engine=profile[eng?.name]||profile.mainEngine||{};
  const box=power.find(p=>/gearbox/i.test(p.type)),gearbox=profile[box?.name]||profile.gearbox||{};
  let torque=array(engine.torque).filter(a=>Array.isArray(a)&&a.length>1&&Number.isFinite(+a[0])&&Number.isFinite(+a[1])).map(a=>a.slice(0,2).map(Number)).sort((a,b)=>a[0]-b[0]);
  let ratios=array(gearbox.gearRatios).map(x=>finite(x)), gears=ratios.filter(x=>x>0);
  m.engine={curve:torque,gears:gears.length?gears:[1],idle:finite(engine.idleRPM,eng?.type==='electricMotor'?0:850),max:finite(engine.maxRPM,6500),
    inertia:finite(engine.inertia,.16),friction:finite(engine.friction,10),dynamic:finite(engine.dynamicFriction,.02),reverse:ratios.find(x=>x<0)||-3,
    clutch:finite(profile.clutch?.lockTorque,480),electric:eng?.type==='electricMotor'};
  if(eng&&!torque.length)warn('Engine has no supported torque curve');
  // Partial vehicle ZIPs can have the axles and differential but omit the
  // shared engine and transmission. Only bridge a selected missing engine
  // in preview mode, never an intentionally empty slot or an undriven axle.
  if(allow&&missingEngine&&!eng&&!torque.length&&power.some(d=>d.type==='differential')){
    m.engine.estimated=true;
    m.engine.curve=[[0,100],[900,145],[3000,225],[4700,215],[6500,145]];
    if(!gears.length)m.engine.gears=[3.6,2.1,1.4,1,.8,.65];
    warn('Estimated powertrain. Add the matching common.zip to load the selected engine and gearbox.');
  }
  if(eng&&power.some(p=>/turbo|supercharger|cvt|dct/i.test(p.type))||profile.turbocharger||profile.supercharger)warn('Forced induction or specialised shift behaviour requires game mode');
  function drive(name){
    let dev=power.find(p=>p.connectedWheel===name),ratio=1,lock=0,hit=false,broken=-1,seen=new Set();
    let hasDiff=false;
    while(dev&&!seen.has(dev.name)){
      seen.add(dev.name);const p={...profile[dev.name],...dev};
      if(p.breakTriggerBeam&&broken<0)broken=beamNames.get(p.breakTriggerBeam)??-1;
      if(/differential/i.test(p.type)){
        hasDiff=true;
        if(!lock)lock=p.diffType==='locked'?2:p.diffType==='lsd'?1:0;
      }
      ratio*=finite(p.gearRatio,1);
      if(dev===eng){hit=true;break}
      if(m.engine.estimated&&hasDiff&&!devices.has(dev.inputName)&&/^(transfercase|gearbox|clutch|mainEngine)$/i.test(dev.inputName)){hit=true;break}
      dev=devices.get(dev.inputName)
    }
    return [hit?ratio:0,lock,broken];
  }
  m.base=m.nodes.length;
  for(const w of wheelRows){
    const a=ids.get(w.node1),b=ids.get(w.node2);if(a==null||b==null||a===b){skip('wheels');continue}
    const axle=/F/i.test(w.name)?'F':'R',prefix='tire_'+axle+'_';
    let tyre=Object.entries(pc.parts||{}).find(([k,v])=>k.startsWith(prefix)&&v&&v!=='none')?.[1]||'';
    const match=String(tyre).match(/(\d{3})[_/](\d{2})[_R](\d{2})/i);
    const rim=finite(w.hubRadius,match?Number(match[3])*.0127:.2),width=finite(w.tireWidth,match?Number(match[1])/1000:.205);
    const radius=finite(w.radius,match?rim+width*Number(match[2])/100:.31);
    if(!w.radius||!w.hubRadius||!w.pressurePSI){
      if(!allow)throw Error('Wheel '+w.name+' is missing dimensions or inflation');
      warn('Estimated tyre settings for '+w.name+(match?' from '+tyre:''));
    }
    if(!(rim>0&&radius>rim&&width>0)){skip('non-pneumatic wheels');continue}
    if(!links.has(key(a,b)))beam(a,b,{beamSpring:8500000,beamDamp:110},true);
    const pos=m.nodes[a].p, axis=unit(minus(pos,m.nodes[b].p)), centre=plus(scale(plus(pos,m.nodes[b].p),.5),scale(axis,finite(w.wheelOffset)));
    if(norm(axis)<.9)throw Error('Coincident wheel axle points');
    const u=unit(cross(axis,Math.abs(axis[2])<.95?[0,0,1]:[0,1,0])), v=cross(axis,u);
    const n=clamp(Math.round(finite(w.numRays,16)),6,64), idx=m.wheels.length, first=m.nodes.length;
    if(idx>=32)throw Error('Too many wheels');
    const hw=finite(w.hubWidth,width*.85), mu=finite(w.frictionCoef,1.04);
    const read=(k,d)=>finite(w[k],d);
    const create=(name,k,d)=>({beamSpring:read(name+'Spring',k),beamDamp:read(name+'Damp',d),
      beamStrength:read(name+'Strength',name.startsWith('hub')?read('hubBeamStrength',FMAX):FMAX),
      beamDeform:read(name+'Deform',name.startsWith('hub')?read('hubBeamDeform',FMAX):FMAX),
      beamPrecompression:read(name+'Precompression',1),dampCutoffHz:read(name+'DampCutoffHz',0)});
    const hub=create('hubTreadBeam',2400000,38), spoke=create('hubSideBeam',2100000,25), hoop=create('hubPeripheryBeam',2000000,25);
    const side=create('wheelSideBeam',195000,22), belt=create('wheelTreadBeam',800000,32),rein=create('wheelPeripheryBeam',650000,26);
    if(w.wheelSideBeamSpringExpansion)Object.assign(side,{beamType:'SUPPORT',springExpansion:w.wheelSideBeamSpringExpansion,
      dampExpansion:w.wheelSideBeamDampExpansion,transitionZone:w.wheelSideTransitionZone});
    const treadReinf=create('wheelTreadReinfBeam',90000,35),sideReinf=create('wheelReinfBeam',33000,25);
    const perimeterReinf=create('wheelPeripheryReinfBeam',81000,25);
    const ring=(r,i)=>first+(r%4)*n+(i+n)%n;
    for(let r=0;r<4;r++)for(let j=0;j<n;j++){
      const tread=r===1||r===2, theta=2*Math.PI*j/n;
      const offset=plus(scale(u,Math.cos(theta)),scale(v,Math.sin(theta)));
      const p=plus(plus(centre,scale(axis,(r<2?1:-1)*(tread?width:hw)*.5)),scale(offset,tread?radius:rim));
      node('@'+idx+'/'+r+'/'+j,p,tread?read('nodeWeight',9/(n*2)):read('hubNodeWeight',8/(n*2)),tread?mu:.55,true,false,idx,tread?2:1)
    }
    let start=m.tris.length;
    for(let j=0;j<n;j++)for(let r=0;r<4;r++){
      let A=ring(r,j),B=ring(r,j+1),C=ring(r+1,j+1),D=ring(r+1,j);
      let edge=r===3?hub:r===1?belt:side, perimeter=r===0||r===3?hoop:rein;
      beam(A,B,perimeter,true);beam(A,D,edge,true);
      let diagonal=r===3?hub:r===1&&w.enableTreadReinfBeams?treadReinf:r===1?belt:side;
      beam(A,C,diagonal,true);beam(B,D,diagonal,true);
      if((r===1||r===2)&&w.enableTirePeripheryReinfBeams)beam(A,ring(r,j+2),perimeterReinf,true);
      if((r===1||r===2)&&w.enableTireReinfBeams)beam(A,ring(r===1?3:0,j),sideReinf,true);
      if(r===0||r===3){beam(A,a,spoke,true);beam(A,b,spoke,true)}
      // Winding follows the closed cross-section from outer rim to tread to inner rim.
      m.tris.push([A,B,C,0,0,idx,-1,-1,-1],[A,C,D,0,0,idx,-1,-1,-1]);
    }
    const [ratio,lock,broken]=drive(w.name);
    m.wheels.push({name:w.name,record:[a,b,first,n,start,n*8,radius,read('pressurePSI',30)*6894.757,read('brakeTorque',0),read('parkingTorque',0),ratio,lock,broken,ids.get(w.nodeArm)??-1,axis[0]>=0?1:-1]})
  }
  if(rig.mesh==='monster-v1'&&m.wheels.length===4&&['ch1','ch3','ch94','ch95','roofL','roofR','fc21','fc22'].every(id=>ids.has(id)))m.rig.mesh=rig.mesh;
  m.notes=[...warnings];m.groups=[...groups.keys()];
  if(m.tris.length>32768||m.slides.length>512||m.bars.length>2048||m.act.length>1024)throw Error('Assembly exceeds compiled limits');
  if(!allow&&(Object.keys(m.skipped).some(k=>k!=='optional beams')||m.notes.length))throw Error('Unresolved import details • '+[...m.notes,...Object.keys(m.skipped)].join(', '));
  return m;
}
module.exports={library,configKeys,defaultConfig,assemble,parse,expression,entries,crc32};
