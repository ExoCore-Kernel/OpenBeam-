// node take-audio.js telemetry.csv run.f32
const fs=require('fs'),{Mixer}=require('./sound');
const bank=Object.fromEntries(['engine','glass','impact','tire'].map(id=>{
 const b=fs.readFileSync(__dirname+'/audio/'+id+'.pcm');return [id,new Int16Array(b.buffer,b.byteOffset,b.length/2)]
}));
const rows=fs.readFileSync(process.argv[2],'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(',').map(Number));
const mixer=new Mixer(bank,48000),n=2000,out=new Float32Array(n*rows.length);
rows.forEach((a,j)=>{
 mixer.update({kmh:a[6],rpm:a[7],gear:a[8],broken:a[9],gas:a[11],faults:a[12],hit:a[14],slip:Math.max(...a.slice(16,20)),load:a[20]});
 mixer.next(out.subarray(j*n,j*n+n))
});
for(let i=0;i<out.length;i++)out[i]*=Math.min(1,i/2200,(out.length-1-i)/12500);
fs.writeFileSync(process.argv[3],Buffer.from(out.buffer));
