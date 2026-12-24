// Shared real-time / offline mixer. Source samples are mono 24 kHz s16le.
// Inputs use SI units except road speed (km/h), shaft speed (rpm) and 0..1 slip.
const {slide}=require('./damage');
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
function sample(a,t){
 const i=Math.floor(t);return ((a[i]||0)*(1-t+i)+(a[i+1]||0)*(t-i))/32768
}
function loop(a,t,end,fade){
 const wrap=end-fade;t=t%wrap;
 let f=Math.min(t/fade,1);
 return f===1?sample(a,t):Math.sqrt(f)*sample(a,t)+Math.sqrt(1-f)*sample(a,t+wrap)
}
function telemetry(sim){
 const a=sim.state;
 return {panel:sim.panelData?Array.from(sim.panelData.slice(0,8)):null,rpm:a[8],gear:a[9],kmh:a[7],broken:a[10],faults:a[20],hit:a[22],gas:sim.inputs?.throttle||0,slip:Math.max(...[0,1,2,3].map(i=>slide(a,i))),load:a[18]}
}
// Crop and taper the first short metallic transient in the existing impact sample.
function snip(bank){
 if(bank.catch)return bank;
 const clip=(length,gain)=>Int16Array.from(bank.impact.subarray(530,530+length),(v,i)=>v*gain*Math.min(i/24,1,(length-i)/(.6*length)));
 return {...bank,catch:clip(2980,.36),tap:clip(880,.18)}
}
class Mixer{
 constructor(bank,rate=48000){
  this.bank=snip(bank);this.rate=rate;this.ratio=24000/rate;this.seed=123;this.shots=[];
  this.p=this.e=this.t=this.lo=this.mid=this.hiss=this.wind=this.rpm=this.slip=this.gas=this.vol=this.cooldown=this.shift=0;
 }
 trigger(id,gain,speed=1){this.shots.push({a:this.bank[id],pos:0,gain,speed})}
 update(x){
  const a=this.prev||{...x,hit:0,faults:0,broken:0};
  if(a.panel&&x.panel){
    const changed=(from,to)=>[4,5,6,7].some(i=>a.panel[i]===from&&x.panel[i]===to);
    if(changed(0,1)||changed(0,4))this.trigger('catch',.65,1.2);
    if(changed(2,0))this.trigger('catch',.96,.91);
  }
  const broken=x.broken-a.broken,lost=x.faults&~a.faults;
  const crash=Math.max(x.hit*.07,Math.sqrt(Math.max(0,broken))*.19);
  if(this.cooldown<=0&&(broken>0||x.hit>3.1)){
   this.trigger('impact',clamp(crash,.16,1.15),crash>.86?.87:1.26);
   this.cooldown=.46;
  }
  if((lost&252)&&!this.shots.some(s=>s.a===this.bank.glass&&s.pos<5800))this.trigger('glass',.89,1.05);
  if(lost&3840&&!(lost&252))this.trigger('glass',.27,1.45);
  if(x.gear!==a.gear&&!(x.faults&1))this.shift=1;
  if(!this.prev)this.rpm=x.rpm;
  this.prev=x;
 }
 next(out){
  const x=this.prev;if(!x)return;
  const ratio=this.ratio,rate=this.rate,rolling=clamp(x.kmh/105,0,1.48);
  const rpm=x.rpm||0,gas=x.gas||0,slip=Math.sqrt(clamp(x.slip)),on=+(rpm>2&&!(x.faults&1));
  const engine=this.bank.engine,tyre=this.bank.tire;
  for(let i=0;i<out.length;i++){
   const noise=(this.seed=this.seed*48271%2147483647)/1073741824-1;
   this.lo+=.019*ratio*2*(noise-this.lo);
   this.mid+=.18*ratio*2*(noise-this.mid);
   this.wind+=.005*ratio*2*(noise-this.wind);
   this.rpm+=(rpm-this.rpm)*(.002*ratio);
   this.gas+=(gas-this.gas)*(.0012*ratio);
   this.slip+=(slip-this.slip)*(.0016*ratio);
   this.vol+=(on-this.vol)*(.004*ratio);
   this.hiss+=(+(x.faults&2?1:0)-this.hiss)*(.00022*ratio);
   this.p=(this.p+Math.PI*2*this.rpm/(60*rate))%(Math.PI*4);
   let p=this.p,l=this.gas;
   const base=loop(engine,this.e,engine.length,7200);
   this.e+=ratio*clamp(this.rpm/3250,.45,2.5);
   // Two firing events per revolution for this four-cylinder preset.
   let exhaust=.59*Math.sin(2*p+.16*Math.sin(p))+.29*Math.sin(4*p)+.19*Math.sin(6*p+.3)+.10*Math.sin(8*p)+.09*Math.sin(10*p)+.08*Math.sin(p/2);
   const motor=(base*(.29+.32*l)+exhaust*(.105+.095*l+.065*this.rpm/6200)*(1+.13*this.mid))*this.vol;
   const skid=loop(tyre,this.t,40500,5000)*this.slip*.62;
   this.t+=ratio*(.89+.1*rolling+.014*Math.sin(p));
   const road=rolling*(.34*this.lo+.12*this.mid+.12*this.wind);
   const steam=this.hiss*(.019*(noise-this.mid)+.17*this.lo+.19*this.wind);
   let hit=0;
   for(let j=this.shots.length-1;j>=0;j--){
    const s=this.shots[j];hit+=sample(s.a,s.pos)*s.gain;s.pos+=ratio*s.speed;
    if(s.pos>=s.a.length)this.shots.splice(j,1)
   }
   let clunk=this.shift*(.43*this.mid+.1*Math.sin(14*this.shift));this.shift*=1-.0013*ratio;
   out[i]=.95*Math.tanh((motor+skid+road+hit+steam+clunk)*1.32);
  }
  this.cooldown-=out.length/rate
 }
}
// Short buffers scheduled on Web Audio's clock so render jitter won't retune the engine.
class CabAudio{
 constructor(){this.enabled=true;this.active=false}
 unlock(){
  if(!this.enabled)return;
  if(!this.ctx){
   const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
   const c=this.ctx=new Audio({latencyHint:'interactive'});
   this.output=c.createGain();this.output.gain.value=0;this.output.connect(c.destination);
   this.bank=Object.fromEntries(Object.entries(AUDIO_BANK).map(([k,raw])=>[k,new Int16Array(Uint8Array.from(atob(raw),x=>x.charCodeAt(0)).buffer)]));
   this.end=0;setInterval(()=>this.pump(),24);
  }
  if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
 }
 tap(){
  if(!this.enabled||!this.ctx||!this.bank)return;
  const ctx=this.ctx;this.bank=snip(this.bank);
  if(!this.click){
   this.click=ctx.createBuffer(1,this.bank.tap.length,24000);
   this.click.getChannelData(0).set(Float32Array.from(this.bank.tap,v=>v/32768));
  }
  let src=ctx.createBufferSource();src.buffer=this.click;src.playbackRate.value=1.4;
  src.connect(ctx.destination);src.start()
 }
 set(sim,run){
  if(!this.ctx)return;
  const a=this.ctx;
  if(sim!==this.sim){this.sim=sim;this.mix=new Mixer(this.bank,a.sampleRate)}
  const yes=!!(this.enabled&&run&&sim?.api&&!document.hidden);
  if(yes!==this.active){
   this.active=yes;this.output.gain.setTargetAtTime(yes?.78:0,a.currentTime,.012);
  }
  if(yes){this.mix.update(telemetry(sim));this.pump()}
 }
 pump(){
  const c=this.ctx;if(!this.active||c.state!=='running'||!this.mix)return;
  let t=c.currentTime;this.end=Math.max(t+.005,this.end);
  while(this.end<t+.089){
   const buf=c.createBuffer(1,1024,c.sampleRate),src=c.createBufferSource();
   this.mix.next(buf.getChannelData(0));src.buffer=buf;src.connect(this.output);src.start(this.end);this.end+=buf.duration;
  }
 }
}
module.exports={Mixer,CabAudio,telemetry,snip};
