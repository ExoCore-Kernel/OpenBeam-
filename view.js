'use strict';
const {Scenery}=require('./scenery');
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,k)=>a.map(x=>x*k);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], len=a=>Math.sqrt(dot(a,a));
const clamp=(a,lo,hi)=>Math.max(lo,Math.min(hi,a));
class View {
 constructor(canvas,redraw){
  this.c=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.reset();
  let pointers=new Map(),gap=()=>lenDiff(...pointers.values());
  const lenDiff=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  window.addEventListener('blur',()=>pointers.clear());window.addEventListener('resize',()=>pointers.clear());
  this.time=14;
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
   if(e.pointerType!=='touch'&&e.button!==2)return;
   e.preventDefault();canvas.setPointerCapture(e.pointerId);
   pointers.set(e.pointerId,[e.clientX,e.clientY])
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
  canvas.onpointermove=e=>{
   if(!pointers.has(e.pointerId))return;
   if(e.pointerType!=='touch'&&!(e.buttons&2)){pointers.delete(e.pointerId);return}
   const [x,y]=pointers.get(e.pointerId),old=pointers.size===2?gap():0;
   pointers.set(e.pointerId,[e.clientX,e.clientY]);
   if(this.driver){
     if(!old){
      this.headYaw=clamp((this.headYaw||0)+(e.clientX-x)*.006,-1.65,1.65);
      this.headPitch=clamp((this.headPitch||0)+(e.clientY-y)*.006,-.63,.69)
     }
   }else if(old)this.zoom=clamp(this.zoom*gap()/old,.15,5);
   else{
    if(this.chase){this.az=this.liveAz??Math.PI;this.el=.225;this.chase=false}
    this.az-=(e.clientX-x)*.009;this.el=clamp(this.el+(e.clientY-y)*.008,-.18,1.54)}
   redraw();
  };
  canvas.addEventListener('wheel',e=>{e.preventDefault();if(this.driver)return;this.zoom=clamp(this.zoom*Math.exp(-e.deltaY*.001),.15,5);redraw()},{passive:false});
  new ResizeObserver(redraw).observe(canvas);
 }
 reset(){this.lift=.39;this.az=2.112;this.el=.112;this.zoom=1}
 fit(nodes){
  let span=0;
  for(let i=0;i<3;i++){const vals=nodes.map(n=>n.p[i]);span=Math.max(span,Math.max(...vals)-Math.min(...vals))}
  this.span=clamp(span,.5,70);this.reset()
 }
 draw(model,pose,broken,center,style,wall,terrain,sim){
   const ctx=this.ctx,w=this.c.clientWidth,h=this.c.clientHeight,dpr=Math.min(devicePixelRatio||1,2,this.limit?this.limit/Math.max(w,h,1):2);
   if(!h||!w)return;
   const width=Math.round(w*dpr),height=Math.round(h*dpr);
   if(width!==this.c.width||height!==this.c.height){this.c.width=width;this.c.height=height}
   ctx.setTransform(dpr,0,0,dpr,0,0);
   if(!this.disabled&&style==='shell'&&model.base>2&&sim?.api){
    try{
     if(!this.scenic)this.scenic=new Scenery(false,!!this.limit);
     const scale=this.limit?Math.min(1,this.limit/width):1;
     const pic=this.scenic.draw(model,pose,center,wall,terrain,this,Math.round(width*scale),Math.round(height*scale),sim);
     ctx.drawImage(pic,0,0,w,h);return;
    }catch(e){this.disabled=true;console.warn('Using structural renderer',e);document.querySelector('#style option').textContent='Surface (2D)'}
   }
   const bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#0d151c');bg.addColorStop(.57,'#1a2934');bg.addColorStop(1,'#0d151c');
   ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
   const sa=Math.sin(this.az),ca=Math.cos(this.az),se=Math.sin(this.el),ce=Math.cos(this.el);
   const right=[ca,sa,0],up=[-sa*se,ca*se,ce],back=[sa*ce,-ca*ce,se],dist=this.span*2.5;
   const scale=Math.min(w*.73,h*1.28)*this.zoom/this.span;
   const proj=p=>{
      let v=sub(p,center),z=dot(v,back),k=scale*dist/Math.max(.18*dist,dist-z);
      return [w*.5+k*dot(v,right),h*.536-k*dot(v,up),z]
   };
   const line=(a,b)=>{ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1])};
   function poly(pts,color,edge,lw=.55){
    ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=lw;ctx.stroke()}
   }
   ctx.save();const cx=Math.round(center[0]),cy=Math.round(center[1]);
   const span=clamp(Math.round(this.span*3/this.zoom),8,35);
   if(terrain){
     const size=Math.max(.5,terrain.step),half=16,patches=[];
     const u0=Math.round(cx/size),v0=Math.round(cy/size);
     const pt=(i,j)=>{let x=(u0+i)*size,y=(v0+j)*size;return [x,y,terrain.height(x,y)]};
     for(let i=-half;i<half;i++)for(let j=-half;j<half;j++){
       let a=pt(i,j),b=pt(i+1,j),c=pt(i+1,j+1),d=pt(i,j+1);
       if([a,b,c,d].some(q=>q[2]<-1e5))continue;
       let z=dot(sub(a,center),back);if(z>dist*.8)continue;
       let value=clamp(Math.floor(43+(a[2]-b[2]+c[2]-b[2])*28/size),17,80);
       let color='rgb('+(value-14)+','+(value+12)+','+(value+11)+')';
       patches.push([z,[a,b,c,d].map(proj),color]);
     }
     patches.sort((a,b)=>a[0]-b[0]);
     for(let p of patches)poly(p[1],p[2],'#627f7e77',.65);
     for(let nodes of terrain.rows)for(let j=1;j<nodes.length;j++){
       const p=nodes[j-1],q=nodes[j],x=(p[0]-terrain.sx)*terrain.step,y=(p[1]-terrain.sy)*terrain.step;
       if(Math.hypot(cx-x,cy-y)>half*size)continue;
       const X=(q[0]-terrain.sx)*terrain.step,Y=(q[1]-terrain.sy)*terrain.step;
       ctx.beginPath();line(proj([x,y,terrain.height(x,y)]),proj([X,Y,terrain.height(X,Y)]));
       ctx.strokeStyle='#93aeae59';ctx.lineWidth=clamp(scale*p[2]*.65,1,180);ctx.stroke()
     }
   }else for(let i=-span;i<=span;i++){
     for(let j=-span;j<span;j++){
       const a=[cx+i,cy+j,0],b=[cx+j,cy+i,0],alpha=Math.max(0,1-Math.hypot(i,j)/span);
       if(!alpha)continue;
       ctx.strokeStyle='rgba(147,181,205,'+alpha*.19+')';ctx.lineWidth=.85;ctx.beginPath();
       line(proj(a),proj(add(a,[0,1,0])));line(proj(b),proj(add(b,[1,0,0])));ctx.stroke()
     }
   }
   let P=model.nodes.map((n,i)=>[pose[i*6],pose[i*6+1],pose[i*6+2]]),S=P.map(proj);
   for(let n=0;n<P.length;n+=4){
     const a=P[n],p=proj([a[0],a[1],terrain?terrain.height(a[0],a[1]):0]);
     ctx.fillStyle='rgba(0,6,12,'+(.084/Math.max(1,2*a[2]))+')';ctx.beginPath();
     ctx.ellipse(p[0],p[1],.37*scale,.37*scale*Math.max(.13,se),0,0,Math.PI*2);ctx.fill()
   }
   if(wall>0){
     let wp=(x,z)=>proj([x,-wall,z]);
     if(Math.abs(center[1]+wall)<span){
       poly([wp(-3,0),wp(3,0),wp(3,1.32),wp(-3,1.32)],'#ae653f59','#ee945c');
       for(let i=-6;i<6;i++)poly([wp(i*.5,.91),wp(i*.5+.23,.91),wp(i*.5+.45,1.24),wp(i*.5+.22,1.24)],'#ffa668ab');
     }
   }
   if(style==='shell'){
    let triangles=[];
    for(let tr of model.tris){
     let [a,b,c]=tr;
     if(broken[tr[6]]||broken[tr[7]]||broken[tr[8]])continue;
     let q=cross(sub(P[b],P[a]),sub(P[c],P[a])),mag=len(q);
     if(mag<1e-8)continue;
     q=mul(q,(dot(q,back)>0?1:-1)/mag);
     const light=clamp(.61+.43*dot(q,[-.37,-.4,.82]),.32,1);
     const avg=(S[a][2]+S[b][2]+S[c][2])/3;
     const tyre=tr[5]>=0,roof=[a,b,c].filter(i=>model.nodes[i].p[2]>.91).length;
     const glass=!tyre&&roof>0&&roof<3;
     const base=tyre?[43,50,57]:glass?[65,101,117]:[94,199,212];
     let rgb=base.map(x=>Math.round(light*x));
     let color='rgb('+rgb.join(',')+')',edge=tyre?'#59636a9c':glass?'#9cb5bd88':'#aeecf6b3';
     triangles.push([avg,[S[a],S[b],S[c]],color,edge])
    }
    for(let {record:r} of model.wheels){
      const start=r[2],n=r[3];
      for(let ring of [0,3]){
        const pts=Array.from({length:n},(_,j)=>S[start+ring*n+j]);
        let middle=pts.reduce((p,a)=>add(p,mul(a,1/n)),[0,0,0]);
        triangles.push([middle[2],pts,'#23323c','#9cabb3']);
        for(let j=0;j<n;j+=2){
          const a=pts[j],b=pts[(j+1)%n];
          triangles.push([middle[2]+.002,[a,b,middle],'#899da7','#b1c5ce'])
        }
      }
    }
    triangles.sort((a,b)=>a[0]-b[0]);
    for(let t of triangles)poly(t[1],t[2],t[3])
   }
   ctx.lineCap='round';
   const edges=[[],[],[],[],[]];
   if(style!=='dots')for(let i=0;i<model.beams.length;i++){
     const [a,b]=model.beams[i];if(broken[i])continue;
     let k=0;
     if(style==='strain'){
       const d=1-len(sub(P[a],P[b]))/Math.max(1e-6,len(sub(model.nodes[a].p,model.nodes[b].p)));
       k=d>.045?3:d<-.045?4:0;
     }else if(model.nodes[a].wheel>=0||model.nodes[b].wheel>=0)k=1;
     else if(model.beams[i][2]>0)k=2;
     edges[k].push([S[a],S[b]]);
   }
   const shell=style==='shell'&&model.tris.length>0;
   ['#92dbee','#a8b9c3','#f1bc78','#ff7049','#6fafff'].forEach((c,k)=>{
     ctx.globalAlpha=shell?[.11,.025,.16,1,1][k]:[.43,.23,.82,1,1][k];
     ctx.strokeStyle=c;ctx.lineWidth=shell?.63:k>2?1.65:.87;ctx.beginPath();
     for(let [a,b] of edges[k])line(a,b);ctx.stroke()
   });
   ctx.globalAlpha=1;
   for(let i=0;i<S.length;i++){
     const n=model.nodes[i],p=S[i];if(shell&&n.wheel>=0)continue;
     let r=style==='dots'?2.4:shell?.93:1.35;
     ctx.fillStyle=shell?'#d5fbff8a':n.wheel>=0?'#b8c3c9':n.fixed?'#ff936c':'#c3f9ec';
     ctx.beginPath();ctx.arc(p[0],p[1],r,0,2*Math.PI);ctx.fill()
   }
   if(style==='strain'||style==='frame'){
     ctx.fillStyle='#ff7947';
     for(let i=0;i<model.beams.length;i++)if(broken[i])for(let k=0;k<2;k++){
       let p=S[model.beams[i][k]];ctx.fillRect(p[0]-1.6,p[1]-1.6,3.2,3.2)
     }
   }
   ctx.restore()
 }
}
module.exports={View};
