const {Engine}=require('../engine'),fs=require('fs'),J=require('../import'),f=require('./files');
(async()=>{
 const args=process.argv.slice(2);
 let db=await J.library([f(__dirname+'/../cars/monster/RM-Monster.zip')]);
 let m=J.assemble(db,'rm_monster','rm_monster/'+(args[5]||'Road_AWD')+'.pc'),sim=new Engine(fs.readFileSync(__dirname+'/../DriveLab.wasm'));
 console.log(m.nodes.length,m.beams.length,m.tris.length,m.act, m.notes);
 sim.load(m,{hz:+args[0]||8000,speed:+args[1]||0,wall:+args[1]?8:0,lift:+args[6]||0,self:+args[2]||0});
 let b=0;console.time('total');let fmt=x=>x.toFixed(2);
 for(let i=0;i<+(args[3]||30);i++){
    try{sim.step(sim.hz/10,{throttle:i<5?0:Number(args[4]||0)})}catch(err){console.log(err.message);break}
    let x=sim.sync();
    console.log([x[0],x[2],x[3],x[5],x[6],x[7],x[8],x[9],x[10],x[11],x[12],x[15],x[32],x[33],x[34],x[35],x[49],x[51]].map(fmt).join(' '));
    if(x[10]!==b&&b<10){let broken=[];sim.broken.forEach((q,i)=>{if(q)broken.push([i,...m.beams[i].slice(0,2).map(y=>m.nodes[y].id)])});console.log(broken.slice(0,10));b=x[10];}
 }console.timeEnd('total')
})()
