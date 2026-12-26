'use strict';
const {entries,parse}=require('./import');
const number=(x,d)=>Number.isFinite(+x)?+x:d, vec=x=>Array.isArray(x)?x.map(Number):String(x||'').trim().split(/\s+/).map(Number);
function collect(x,blocks,spawns,roads){
  if(!x||typeof x!=='object')return;
  const type=x.class||x.className;
  if(/^TSStatic$/i.test(type)&&typeof x.shapeName==='string')blocks.objects.push(x);
  if(type==='TerrainBlock'||x.terrainFile)blocks.push(x);
  if(/SpawnSphere|BeamNGVehicle|CameraBookmark|PlayerDropPoint/i.test(type)&&x.position)spawns.push({name:x.name||'Spawn '+(spawns.length+1),p:vec(x.position)});
  if(type==='DecalRoad'&&Array.isArray(x.nodes)){x.nodes.material=x.material;roads.push(x.nodes)}
  for(const item of Array.isArray(x)?x:Object.values(x))if(item&&typeof item==='object'&&(!type||item===x.children||item===x.childs||item===x.objects))collect(item,blocks,spawns,roads);
}
async function readMap(input){
 const list=[];
 for(let f of input){
   if(/\.zip$/i.test(f.name)){for(const file of await entries(f,true))list.push(file)}
   else list.push({name:f.name,raw:f.size,text:()=>f.text(),data:async()=>new Uint8Array(await f.arrayBuffer())})
 }
 const blocks=[],points=[],roads=[];blocks.objects=[];
 let notes=0,budget=64000000;
 const scenes=list.filter(x=>/(?:^|\/)(?:items|main)\.level\.json$/i.test(x.name));
 // Prefer the active scene over old .mis backups in upgraded archives.
 for(const file of scenes.length?scenes:list.filter(x=>/\.mis$/i.test(x.name))){
  budget-=file.raw||0;if(budget<0){notes++;break}
  const text=await file.text();
  if(/\.mis$/i.test(file.name)){
    for(const r of text.matchAll(/\bnew\s+(TerrainBlock|SpawnSphere|TSStatic)\s*\(([^)]*)\)\s*\{([^{}]*)\}/g)){
      const o=Object.assign(Object.create(null),{class:r[1],name:r[2]});
      for(const pair of r[3].matchAll(/\b(\w+)\s*=\s*(?:"([^"]*)"|([^;"]+))\s*;/g))o[pair[1]]=(pair[2]??pair[3]).trim();
      collect(o,blocks,points,roads);
    }
  }else{
    let obj;
    try{obj=JSON.parse(text)}catch{try{obj=parse(text)}catch{}}
    if(obj)collect(obj,blocks,points,roads);
    else for(const line of text.split(/\r?\n/))if(line.trim())try{collect(parse(line),blocks,points,roads)}catch{notes++}
  }
 }
 const candidates=list.filter(x=>/\.ter$/i.test(x.name));
 if(!candidates.length)throw Error('No TerrainBlock .ter in this level. Mesh-only maps need the installed game.');
 const field=candidates.find(e=>blocks.some(b=>String(b.terrainFile).toLowerCase().endsWith(e.name.split('/').pop().toLowerCase())))||candidates.sort((a,b)=>(b.raw||0)-(a.raw||0))[0];
 const block=blocks.find(b=>String(b.terrainFile).toLowerCase().endsWith(field.name.split('/').pop().toLowerCase()))||blocks[0]||{};
 const data=await field.data(),view=new DataView(data.buffer,data.byteOffset,data.byteLength),n=view.getUint32(1,true),version=data[0];
 if(version<7||version>9||n<4||n>8192||5+3*n*n>data.length)throw Error('Unsupported or incomplete .ter • expected v7–9 with a height and layer grid');
 const heights=new Uint16Array(n*n);for(let i=0;i<heights.length;i++)heights[i]=view.getUint16(5+2*i,true);
 let layers=data.subarray(5+2*n*n,5+3*n*n);
 const step=number(block.squareSize,1),factor=number(block.maxHeight,2048)/65536;
 if(step<.05||step>100||factor<=0||factor>10)throw Error('Invalid terrain scale');
 const position=block.position?vec(block.position):[-n*step/2,-n*step/2,0];
 const sample=(x,y)=>x<0||y<0||x>=n||y>=n||layers[x+n*y]===255?-1e7:heights[x+n*y]*factor;
 const spawns=points.map(({name,p})=>({name,x:Math.round((p[0]-position[0])/step),y:Math.round((p[1]-position[1])/step)})).filter(o=>sample(o.x,o.y)>-1e6);
 let best=Infinity,level;
 const jump=Math.max(2,n>>7),r=Math.max(1,Math.round(3/step));
 for(let y=r;y<n-r;y+=jump)for(let x=r;x<n-r;x+=jump){
   const h=sample(x,y);if(h<0)continue;
   let e=Math.max(...[sample(x-r,y),sample(x+r,y),sample(x,y-r),sample(x,y+r),sample(x,y-3*r)].map(v=>Math.abs(v-h)))+.25*Math.hypot(x/n-.5,y/n-.5);
   if(e<best){best=e;level={name:'Level ground near centre',x,y}}
 }
 spawns.sort((a,b)=>Number(/^spawn_default$/i.test(b.name))-Number(/^spawn_default$/i.test(a.name))||Number(/^spawn/i.test(b.name))-Number(/^spawn/i.test(a.name)));
 if(level)spawns.push(level);
 if(!spawns.length)throw Error('No usable terrain near a spawn');
 const rows=roads.map(nodes=>nodes.map(q=>{const p=vec(q);return [(p[0]-position[0])/step,(p[1]-position[1])/step,number(p[3],4)]}).filter(p=>p.every(Number.isFinite)));
 const map={layers,markings:roads.filter(r=>r.material==="gm_crashtestmarkings"),name:field.name.split('/').pop(),version,n,step,position,spawns,rows,sample,notes,details:(block.terrainFile?'':' · default scale')+(candidates.length>1?' · one terrain active':''),
  spawn(i){
    const spot=spawns[i];this.sx=spot.x;this.sy=spot.y;this.base=sample(this.sx,this.sy);this.focus=null;
    let top=0;for(let x=-1;x<=1;x++)for(let y=-2;y<=2;y++)top=Math.max(top,this.height(x,y));
    this.lift=Math.min(4,top+.03);
  },
  height(x,y){
    const u=x/step+this.sx,v=y/step+this.sy,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    const h=sample(i,j),r=sample(i+1,j),s=sample(i,j+1),t=sample(i+1,j+1);
    return h-this.base+a*(a>b?r-h:t-s)+b*(a>b?t-r:s-h)
  },
  update(sim,x,y){
    let dx=Math.round(x/step),dy=Math.round(y/step);
    if(dx+this.sx<0||dx+this.sx>=n-1||dy+this.sy<0||dy+this.sy>=n-1)throw Error('Reached the map edge. Reset or choose another spawn.');
    if(this.focus&&this.focus[0]===sim&&Math.abs(this.focus[1]-dx)<60&&Math.abs(this.focus[2]-dy)<60)return;
    let startX=dx-128,startY=dy-128;
    const address=sim.api.lab_field(startX*step,startY*step,step,1);
    if(!address)throw Error('Invalid height data');
    let tile=new Float32Array(sim.api.memory.buffer,address,65536);
    for(let j=0;j<256;j++)for(let i=0;i<256;i++)tile[j*256+i]=sample(startX+this.sx+i,startY+this.sy+j)-this.base;
    this.focus=[sim,dx,dy]
  }
 };
 map.slate=/^Slate_Pass[.]ter$/i.test(map.name)&&n===768;
 if(/^cliff[.]ter$/i.test(map.name)&&n===2048&&step===1){
   map.ocean=true;
   const posts=[[1098,914,'South Ridge'],[1123,1124,'Rock ledge'],[910,1168,'Summit'],[914,1164,'Upper ledge'],[1005,1340,'North slope'],[1003,1341,'Ocean turn'],[851,1377,'Northern ramp'],[1428,641,'East Ridge'],[384,1593,'West bluff'],[1165,1378,'North bluff']];
   spawns.unshift(...posts.filter(([x,y])=>sample(x,y)>0).map(([x,y,name])=>({name:'Cliff · '+name,x,y})));
   const art=['rock-05-d.dds','rock-05-n.dds'].map(f=>list.find(e=>e.name.toLowerCase().endsWith('/'+f)));
   if(art.every(Boolean))try{map.art=await Promise.all(art.map(f=>f.data()))}catch(e){notes++}
 }
 // Resolve the six original v7 materials by name, combining the two Grass slots.
 const at=5+3*n*n;
 if(map.ocean&&at+4<=data.length){
  try{
   const count=view.getUint32(at,true),reader=new TextDecoder(),table=[];let pos=at+4;
   if(count>256)throw Error('Terrain material count');
   for(let k=0;k<count;k++){
    const len=data[pos++],key=reader.decode(data.subarray(pos,pos+len)).toLowerCase();pos+=len;
    table.push(({grass:0,grass2:1,rockydirt:2,beachsand:3})[key]??4);
   }
   const names=['overlay_map','grass-01-d','grass-01-n','grass-02-d','grass-02-n','rockydirt-01-d','rockydirt-01-n','sand-01-d','sand-01-n','rock-05-d','rock-05-n'];
   const sources=names.map(f=>list.find(e=>e.name.toLowerCase().endsWith('/terrains/'+f+'.dds')));
   if(sources.every(e=>e&&e.raw<8500000)&&table.length){
    const imgs=await Promise.all(sources.map(f=>f.data()));
    map.art=imgs.slice(-2);map.surfaces=imgs.slice(0,-2);
    map.layer=(x,y)=>table[layers[Math.round(x/step+map.sx)+Math.round(y/step+map.sy)*n]]??4;
    map.details+=' · 5 mapped surfaces';
   }
  }catch(e){console.warn('Using single surface',e)}
 }
 if(/(?:^|\/)gridmap(?:[_ -]?v?\d+)?(?:\/|\.ter$)/i.test(field.name)&&typeof DOMParser!=='undefined'){
   await require('./grid').gridMap(map,list,blocks.objects);
 }
 map.spawn(0);return map;
}
module.exports={readMap};
