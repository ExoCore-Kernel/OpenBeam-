const {Engine}=require('./engine'),{View}=require('./view'),{inflateSync}=require('fflate');
const bytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
const scenarios=JSON.parse(new TextDecoder().decode(inflateSync(bytes(LAB_MODELS))));
document.body.innerHTML='<canvas id="record" style="width:1280px;height:720px"></canvas>';
const screen=document.getElementById('record'),ctx=screen.getContext('2d');
const view=new View(screen,()=>{}), sim=new Engine(bytes(LAB_WASM));
let m,s,k=-1,idx=-1,scene={},prev=0;
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function label(text,x,y,sz,color='#ebf2f6',weight=500,mono=false){
 ctx.font=weight+' '+sz+'px '+(mono?'monospace':'Arial, sans-serif');ctx.fillStyle=color;ctx.fillText(String(text),x,y)
}
let lime='#c2f968',muted='#adbfcd',aqua='#8ce3ed',orange='#ff996a';
window.frame=function(ch,i,still=false){
 const fps=30,t=i/fps,pc=['Road_AWD','Track_AWD','Sport_RWD'][ch];
 if(k!==ch||i<idx){
  k=ch;idx=-1;prev=0;m=scenarios['rm_monster/'+pc+'.pc'];
  scene={self:true,hz:8000,wall:[0,22,8][ch],speed:[0,0,75][ch]};sim.load(m,scene);view.fit(m.nodes)
 }
 let c,progress;
 const clock=z=>ch===1?(z<3?z:3+(z-3)*.28):ch===2?z*.25:z;
 while(idx<i){
   idx++;let z=clock(idx/fps);
   c=ch===0?{throttle:z>=.5&&z<8?1:0,steering:z>=2&&z<3.2?.15:z>=3.2&&z<4.4?-.15:0,brake:z>=8?1:0}:
     ch===1?{throttle:z>.4?1:0,steering:z>1.8&&z<2.65?.075:0}:{};
   let target=Math.round(z*8000);sim.step(target-prev,c);prev=target;
 }
 if(!c)c={};
 s=sim.sync();
 let ang=ch===0?(-.94-Math.min(1,t/4.4)*1.55+Math.max(0,t-6)*.21):ch===1?(-1.95+.41*Math.min(1,t/3)):(-1.15-.84*t/5);
 view.az=ang;view.el=ch===0?.34+.37*Math.sin(Math.min(1,t/10)*Math.PI):ch===1?.32:.65;view.zoom=ch===1?.84:.9;
 view.draw(m,sim.pose,sim.broken,[s[1],s[2],Math.max(.56,s[3])],ch===2?'strain':'shell',scene.wall);
 rect(0,0,1280,103,'#0c131bea');rect(0,0,8,103,lime);rect(0,103,1280,1,'#34434f');
 label('DriveLab', 30,43,30,'white',750);
 label('STANDALONE   /   8 kHz',30,75,15,muted,500,true);
 label(['01    Acceleration, steering & braking','02    Driven impact from rest','03    75 km/h wall impact'][ch],292,43,28,'white',650);
 label('Monster  /  '+pc+'.pc  •  '+m.engine.gears.length+' speeds  •  '+m.wheels[0].record[10].toFixed(2)+' final drive',292,76,17,aqua,500,true);
 label(['1× speed',t<3?'1× speed':'0.28× speed','0.25× speed'][ch],1066,43,20,lime,600,true);
 label('SIM   '+s[0].toFixed(2)+' s',1066,75,16,muted,500,true);
 rect(0,598,1280,122,'#0e151bf8');rect(0,598,1280,1,'#405360');
 const metric=(x,name,v,col)=>{label(name,x,633,15,muted,500,true);label(v,x,683,37,col,650,true)};
 metric(30,'SPEED   km/h',s[7].toFixed(1),lime);metric(213,'ENGINE   rpm',Math.round(s[8]),'#fafafa');metric(399,'GEAR',s[9],aqua);
 metric(520,'RR TORQUE   Nm',Math.round(s[34]),'#fafafa');metric(754,'BROKEN BEAMS',s[10],s[10]?orange:'#fff');
 if(ch!==2){
   const bar=(y,name,n,col)=>{label(name,953,y+4,14,muted,500,true);rect(1054,y-6,193,9,'#273641');rect(1054,y-6,193*n,9,col)};
   bar(628,'THROTTLE',c.throttle||0,lime);bar(659,'BRAKE',c.brake||0,orange);
   bar(690,'STEER',0,aqua);rect(1150,681,2,16,muted);rect(1150,684,96*(c.steering||0),9,aqua)
 }else{label('COMPRESSION',965,650,17,orange,650,true);label('EXTENSION',965,680,17,'#84bbff',650,true)}
 let msg=ch===0?(t<.5?'IDLE':t<2?'FULL THROTTLE':t<3.2?'STEER +15%':t<4.4?'STEER -15%':t<8?'FULL THROTTLE':'BRAKING'):
 ch===1?(s[11]>0?'WALL CONTACT':t<.4?'IDLE':'FULL THROTTLE'):(s[11]>0?'POST-IMPACT':'INITIAL SPEED TEST');
 label(msg,32,145,17,s[11]?orange:lime,600,true);
 return [Array.from(s.slice(0,19)),screen.toDataURL('image/jpeg',still?.94:.91).split(',')[1]]
}
