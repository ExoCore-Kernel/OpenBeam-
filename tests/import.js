'use strict';
const assert=require('node:assert/strict');
const {zipSync,strToU8}=require('fflate');
const J=require('../import'),{readMap}=require('../map');
global.DOMParser=require('@xmldom/xmldom').DOMParser;
function archive(files){
 const items=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,typeof v==='string'?strToU8(v):v]));
 return new File([zipSync(items)],'test.zip')
}
(async()=>{
 const body={slotType:'main',nodes:[['id','posX','posY','posZ'],['a',0,0,1],['b',0,1,1]],beams:[['id1:','id2:'],['a','b']]};
 const main=JSON.stringify({tourer:body})+'\n'.repeat(185)+'} // redundant';
 assert.throws(()=>J.parse(main),/Trailing data at line 186/);
 const db=await J.library([archive({
  'vehicles/tourer/tourer.jbeam':main,
  'vehicles/tourer/info.json':'{"default_pc":"road.pc"}',
  'vehicles/tourer/road.pc':'{"old":"slot"}{"format":2,"parts":{},"vars":{"tune":3}}'
 })]);
 assert.deepEqual(db.notes,[]);
 const car=J.assemble(db,'tourer',J.defaultConfig(db,'tourer'));
 assert.equal(car.vars.tune,3);assert.equal(car.nodes.length,2);
 for(const text of ['{"x":{','{} garbage','{}{}','{} } run()']){
  const bad=await J.library([archive({'bad.jbeam':text})]);assert.equal(bad.files,0);assert.equal(bad.notes.length,1)
 }
 const ter=new Uint8Array(5+3*32*32);ter[0]=7;ter[1]=32;
 const model='<COLLADA><geometry id="g"><source id="p"><float_array>0 0 0 1 0 0 0 1 0</float_array></source><vertices id="v"><input semantic="POSITION" source="#p"/></vertices><triangles><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles></geometry><visual_scene><node name="Ramp"><instance_geometry url="#g"/></node></visual_scene></COLLADA>';
 const shape='/levels/GridMap/art/ramps/Ramp.dae';
 const placement={class:'TSStatic',shapeName:shape,position:[1,2,3],scale:[2,1,1]};
 for(const scene of [
  {'main.level.json':JSON.stringify({class:'SimGroup',childs:[placement]})},
  {'main.mis':'new TSStatic() { shapeName = "'+shape+'"; position = "1 2 3"; scale = "2 1 1"; hidden = "0"; };'}
 ]){
  const map=await readMap([archive({'GridMap.ter':ter,'wrapper/levels/gridmap/art/ramps/ramp.DAE':model,...scene})]);
  assert.equal(map.grid.instances,1);assert.equal(map.grid.faces,1);
  assert.deepEqual(map.grid.parts[0].bounds,[1,2,3,3,3,3]);
  const [x,y,z]=map.localOrigin();assert.deepEqual(map.collider()[0].slice(0,3),[1-x,2-y,3-z])
 }
 assert.equal((await readMap([archive({'GridMap.ter':ter})])).grid.instances,0);
 console.log('Vehicle records, malformed input, wrapped maps, legacy placements and collision geometry passed')
})().catch(e=>{console.error(e);process.exitCode=1})
