// Build the film overlay from recorded state. libass, 1280x720 at 24 fps.
const fs=require('fs');
const rows=fs.readFileSync(process.argv[2],'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(',').map(Number));
let track=`[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: HUD,Inter,21,&H00FFFFFF,&H00FFFFFF,&H0015222B,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
`;
const time=i=>{let c=Math.max(0,Math.floor((i-.35)*100/24));return '0:00:'+String(Math.floor(c/100)).padStart(2,'0')+'.'+String(c%100).padStart(2,'0')};
const W='FBFEFF',M='B4C2CB',L='C1FA60',A='FFB45B',R='FF8764',D='09121A';
const color=c=>'&H'+c.slice(4)+c.slice(2,4)+c.slice(0,2)+'&';
for(let i=0;i<rows.length;i++){
 let a=rows[i];
 const emit=(z,text)=>track+='Dialogue: '+z+','+time(i)+','+time(i+1)+',HUD,,0,0,0,,'+text+'\n';
 const txt=(x,y,s,size=19,c=W,font='Inter',anchor=7,extra='')=>emit(2,'{\\pos('+x+','+y+')\\an'+anchor+'\\fs'+size+'\\fn'+font+'\\c'+color(c)+extra+'}'+s);
 const box=(x,y,w,h,c=D,alpha='20',z=0)=>emit(z,'{\\p1\\pos('+x+','+y+')\\c'+color(c)+'\\alpha&H'+alpha+'&}m 0 0 l '+w+' 0 '+w+' '+h+' 0 '+h+'{\\p0}');
 const rpm=Math.round(Math.max(0,a[7])),speed=Math.round(a[6]),failed=a[12]|0;
 const hot=failed&1;
 box(36,593,330,92,D,'17');box(36,593,5,92,hot?R:L,'00',1);
 txt(56,596,String(speed),62,W,'Barlow Condensed',7,'\\i1');
 txt(58,658,'KM/H',14,M,'Inter',7,'\\fsp2');
 box(158,609,44,46,hot?'57271E':'283C42','00',1);
 txt(180,632,String(a[8]),35,hot?R:L,'Barlow Condensed',5);
 txt(217,610,String(rpm),29,hot?R:W,'Inter');txt(347,620,'RPM',14,M,'Inter',9);
 for(let q=0;q<17;q++)box(218+q*8,647,6,8,q<Math.round(17*rpm/7000)?(q>13?R:L):'485662','00',1);
 txt(158,663,hot?'ENGINE OFF':a[15]?'HANDBRAKE':a[11]?'THROTTLE':'COAST',13,hot?R:a[15]?A:L,'Inter',7,'\\fsp1.4');
 let status=failed&3?'DAMAGE':Math.max(...a.slice(16,20))>.35?'TYRE SLIP':a[14]>2.8?'CONTACT':'';
 if(status){
   let faults=[];
   if(failed&1)faults.push('Engine seized');
   if(failed&2)faults.push('Radiator leak');
   if(failed&4)faults.push('Windscreen cracked');
   if(failed&24)faults.push((failed&24)===24?'Both side windows shattered':(failed&8?'Left window shattered':'Right window shattered'));
   if(failed&768)faults.push((failed&768)===768?'Both headlights broken':'Headlight broken');
   if(!faults.length)faults.push(status==='TYRE SLIP'?'Rear tyres sliding':'Barrier impact');
   let h=47+24*faults.length,y=failed?34:685-h;
   box(931,y,313,h,D,'17');box(931,y,4,h,hot?R:A,'00',1);
   txt(951,y+11,status,16,hot?R:A,'Inter',7,'\\fsp1.8');
   if(a[9])txt(1228,y+11,a[9]+' BEAMS',15,M,'Inter',9);
   faults.forEach((s,k)=>txt(951,y+35+k*24,s,20))
 }
}
fs.writeFileSync(process.argv[3],track);
