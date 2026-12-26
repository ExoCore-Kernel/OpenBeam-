/* DriveLab. Independent extensions around the structural kernel.
 * The constants for tyre contact and controller behaviour below are estimates.
 * Build this translation unit alone, with contraction disabled. */
#define DRIVE_COMPENSATED
#include "drive_core.c"
#include "world.h"
typedef DriveVec V;
#define N 4000
#define B 65534
#define T 32768
#define W 32
#define RPM 9.549296586f
#define ZERO ((V){0,0,0})
static float clip(float v,float a,float b){return mn(mx(v,a),b);}
static V unit(V a){return divide(a,mx(length(a),1e-12f));}
typedef struct { float mu; int collision,self,wheel,kind,glass; } Material;
typedef struct { int a,b,c,collision;float drag;int wheel,link[3],inactive; } Face;
typedef struct { int a,b,c;float spring,tol,strength;int capped,broken; } Rail;
typedef struct { int id;float factor,in,out;int signal;float initial,state; } Actuator;
typedef struct {int id;float start,end,dt;} Ramp;
typedef struct { V p[3],normal;float mu; } Terrain;
typedef struct {
 int a,b,first,rays,face,count;
 float radius,pressure,brake,parking,ratio;
 int lock,shaft,arm;
 float sign,volume,psi,omega,torque,load,spinInertia;
 int flat;
} Wheel;
typedef struct {
 float idle,limit,inertia,friction,viscous,reverse,capacity;
 int electric;
 float curve[512][2],gear[33],av,torque,shift;
 int ncurve,ngears,current;
} Motor;
static DriveSystem s;
static DriveNode nd[N];
static DriveBeam links[B];
static DriveTorsion torsion[2048];
static int sequence[B],family[B],family_broken[B+1];
static Material mats[N];
static Face tri[T];
static V normal[T];
static Wheel wheels[W];
/* Rendered wheel and contact envelope use the same four pressure-wheel rings.
 * A conventional mount is not a fender. Include shell samples only if clear
 * of the rotating assembly at rest, and ignore axle neighbours. */
typedef struct {float offset,half;int count;unsigned short ids[N];} WheelWell;
static WheelWell wells[W];
static unsigned wheel_hits,close_ticks;
unsigned lab_wheel_contacts(void){return wheel_hits;}
static void init_wells(void);
static Rail rail[512];
static Actuator hyd[1024];
static Ramp ramps[B];
static Motor motor;
/* Linear bounding volume tree for the static collision mesh. Vertex winding stays
   intact and ray queries still enumerate the original faces in input order. */
#define LAND_LIMIT 245760
static Terrain land[LAND_LIMIT];
typedef struct { V lo,hi; int end,first,count; } LandBox;
static LandBox tree[2*LAND_LIMIT];
typedef struct {V p;int count,ids[64];} Proximity;
static Proximity closeFaces[N];
static int order[LAND_LIMIT],boxes;
static float centreAxis(int i,int a){
 V *v=land[i].p;
 return a==0?v[0].x+v[1].x+v[2].x:a==1?v[0].y+v[1].y+v[2].y:v[0].z+v[1].z+v[2].z;
}
static void landBox(int first,int last,int depth){
 LandBox *b=tree+boxes++;
 V lo=land[order[first]].p[0],hi=lo;
 for(int j=first;j<last;j++)for(int k=0;k<3;k++){
  V v=land[order[j]].p[k];
  lo.x=mn(lo.x,v.x);lo.y=mn(lo.y,v.y);lo.z=mn(lo.z,v.z);
  hi.x=mx(hi.x,v.x);hi.y=mx(hi.y,v.y);hi.z=mx(hi.z,v.z);
 }
 b->lo=lo;b->hi=hi;b->first=first;b->count=last-first;
 if(last-first>6){
  V d=sub(hi,lo);int a=d.x>d.y?(d.x>d.z?0:2):(d.y>d.z?1:2);
  float pivot=1.5f*(a==0?lo.x+hi.x:a==1?lo.y+hi.y:lo.z+hi.z);
  int mid=first;
  if(depth<24)for(int j=first;j<last;j++)if(centreAxis(order[j],a)<pivot){
   int v=order[j];order[j]=order[mid];order[mid++]=v;
  }
  if(mid<=first||mid==last)mid=(first+last)/2;
  b->count=0;landBox(first,mid,depth+1);landBox(mid,last,depth+1);
 }
 b->end=boxes;
}

static float in[64],pose[6*N],state[32+8*W],ctrl[5];
static unsigned char broken[B],nearby[N][(N+7)/8];
static int nt,nw,nbars,nrail,nact,nramp,nland,stage,self,nbase;
static unsigned seen_breaks,wall_hits,self_hits,floor_hits,mesh_hits;
static float wall,kg,vehicle_mass;
/* Per connected assembly. A loose wheel or door can still be moving
 * long after the rest of the wreck has stopped. */
typedef struct {
 V momentum;
 float support,energy,peak,delay,quiet,blend;
 int asleep;
} Rest;
static Rest rest_state[N];
static int parent[N],sleepers;
static void wake_part(int node){
 if(!seen_breaks)return;
 Rest *a=rest_state+parent[node];
 if(a->asleep){a->asleep=0;--sleepers;}
 a->delay=.4f;a->quiet=a->blend=0;
}
static void support_load(int node,float vertical_force){
 if(seen_breaks&&vertical_force>0)rest_state[parent[node]].support+=vertical_force;
}
static void wake_contact(int a,int b,float speed){
 if(sleepers&&speed>.08f&&parent[a]!=parent[b]&&
    (rest_state[parent[a]].asleep||rest_state[parent[b]].asleep)){
   wake_part(a);wake_part(b);
 }
}
static unsigned char attached[N];
unsigned char *lab_attached(void){return attached;}
static float gstep;
static int substeps;
static V impact_sum;
static float pulse,contact_age[N],closing[N],road_speed;
static int last_surface[N];
typedef struct {int bit,a,b;float min2,max2,dwell;int local[24],count;} Mount;
static Mount mounts[120];
static int nmount,failed;
static float coolant,watts[4],weight[4],work[4],vertical[4],shock;
int lab_watch(int bit,int a,int b,float fraction){
 if(stage!=2||bit<0||bit>=16||a<0||a>=s.nn||b<0||b>=s.nn||nmount>=120||!(fraction>0&&fraction<1))return -1;
 V d=sub(nd[a].p,nd[b].p);float r=dot(d,d);
 if(r<.0001f)return -1;
 Mount *m=mounts+nmount++;
 m->bit=1<<bit;m->a=a;m->b=b;m->min2=(1-fraction)*(1-fraction)*r;m->max2=(1+fraction)*(1+fraction)*r;
 m->count=0;m->dwell=0;
 /* Cache nearby body nodes at rest so a lateral hit cannot break both
    lamps or transmit a fictitious local impact across the whole car. */
 m->local[m->count++]=a;m->local[m->count++]=b;
 for(int k=0;k<s.nn&&m->count<24;k++){
   if(k==a||k==b||mats[k].wheel>=0)continue;
   V x=sub(nd[k].p,nd[a].p),y=sub(nd[k].p,nd[b].p);
   if(mn(dot(x,x),dot(y,y))<.31f)m->local[m->count++]=k;
 }
 return 0;
}
int lab_fail(int bits){
 if(stage!=2||bits<0||bits>65535)return -1;
 failed|=bits;
 if(failed&1){motor.av=motor.torque=0;}
 return failed;
}
static void monitor(void){
 for(int i=0;i<nmount;i++){
   Mount *m=mounts+i;if(failed&m->bit)continue;
   V d=sub(nd[m->a].p,nd[m->b].p);float v=dot(d,d);
   float dt=8*s.dt;
   if(v>=m->min2&&v<=m->max2){m->dwell=mx(0,m->dwell-2*dt);continue;}
   float local=0;
   for(int k=0;k<m->count;k++){
     int id=m->local[k];
     if(contact_age[id]>0)local=mx(local,closing[id]);
   }
   int engine=m->bit==1,rad=m->bit==2,front=m->bit==4,glass=m->bit>=4&&m->bit<256;
   /* Require sustained crush plus a real impulse. Thermal and manual
      failures use lab_fail directly and are independent of crash sensors. */
   int severe=engine?(pulse>7.8f&&local>6.f):rad?(pulse>3.5f&&local>3):
      front?(pulse>5.1f||local>5.5f):glass?(local>4.3f):(local>1.9f);
   if(!severe){m->dwell=0;continue;}
   m->dwell+=dt;
   if(m->dwell>=(engine?.006f:glass?.0025f:.002f))lab_fail(m->bit);
 }
}
float *lab_buffer(void){return in;}
int lab_begin(int nodes,int beams,int fixed,int hz,float gravity){
 stage=0;nmount=failed=0;coolant=88;shock=pulse=road_speed=0;impact_sum=ZERO;
 if(hz<500||hz>100000)return -1;
 substeps=(7999+hz)/hz;hz*=substeps;
 for(int i=0;i<4;i++)watts[i]=weight[i]=0;
 for(int i=0;i<5;i++)ctrl[i]=0;
 if(fixed<0||fixed>nodes||hz<500||hz>100000||drive_init(&s,nd,nodes,links,sequence,beams,hz,gravity))return -1;
 s.first_dynamic=fixed;motor=(Motor){0};nt=nw=nbars=nrail=nact=nramp=nland=nbase=0;
 sleepers=0;wall_hits=self_hits=floor_hits=mesh_hits=seen_breaks=0;kg=0;
 for(int i=0;i<=beams;i++)family_broken[i]=0;
 for(int i=0;i<nodes;i++)for(int j=0;j<(nodes+7)/8;j++)nearby[i][j]=0;
 for(int i=0;i<nodes;i++){attached[i]=1;position_error[i]=ZERO;contact_age[i]=closing[i]=0;last_surface[i]=-1;}
 gstep=0;stage=1;return 0;
}
static int idx(float x,int max){return x>=0&&x<max&&x==(float)(int)x;}
static int nodeid(float x){return idx(x,s.nn);}
static V get3(int k){return (V){in[k],in[k+1],in[k+2]};}
static int tag(float x){return x==-1||idx(x,s.nb);}
static int record_beam(int i){
 if(!idx((float)i,s.nb)||!nodeid(in[0])||!nodeid(in[1])||!idx(in[2],5)||
    (in[2]==4&&!nodeid(in[31]))||!idx(in[32],s.nb+1))return -2;
 DriveSpec d=drive_defaults((int)in[0],(int)in[1]);
 d.type=(int)in[2];d.spring=in[3];d.damping=in[4];d.cutoff_hz=in[5];
 d.strength=in[6];d.yield_force=in[7];d.compression_limit=in[8];d.extension_limit=in[9];d.yield_cap=in[10];
 d.precompression=in[11];d.tension_spring=in[12];d.tension_damping=in[13];d.transition_ratio=in[14];
 d.long_bound=in[15];d.short_bound=in[16];d.limit_spring=in[17];d.transition_metres=in[18];
 d.speed[0]=in[19];d.speed[1]=in[20];d.rebound=in[21];d.high[0]=in[22];d.high[1]=in[23];
 d.limit_damping[0]=in[24];d.limit_damping[1]=in[25];d.pressure=in[26];d.surface=in[27];
 d.volume_factor=in[28];d.burst_pressure=in[29];d.pressure_ceiling=in[30];if(d.type==4)d.pivot=(int)in[31];
 if(links[i].type!=-1||drive_beam(&s,i,&d))return -3;
 family[i]=(int)in[32];int a=d.a,b=d.b;
 nearby[a][b>>3]|=1<<(b&7);nearby[b][a>>3]|=1<<(a&7);
 if(in[33]>0&&d.precompression!=1){
   DriveBeam *g=links+i;ramps[nramp++]=(Ramp){i,g->previous,g->rest,1/in[33]};g->rest=g->previous;
 }
 return 0;
}
int lab_put(int kind,int i){
 if(stage!=1||i<0)return -1;
 for(int j=0;j<64;j++)if(!__builtin_isfinite(in[j]))return -2;
 switch(kind){
 case LAB_NODE:
   if(i>=s.nn||!(in[7]==-1||idx(in[7],W))||!idx(in[8],3)||nd[i].mass>0)return -2;
   if(drive_node(&s,i,get3(0),ZERO,in[3]))return -3;
   mats[i]=(Material){clip(in[4],0,10),in[5]!=0,in[6]!=0,(int)in[7],(int)in[8],idx(in[9],256)?((int)in[9]&252):0};
   kg+=in[3];nbase+=(in[7]<0);return 0;
 case LAB_BEAM:return record_beam(i);
 case LAB_FACE:
   if(i!=nt||i>=T||!nodeid(in[0])||!nodeid(in[1])||!nodeid(in[2])||!(in[5]==-1||idx(in[5],W))||
      !tag(in[6])||!tag(in[7])||!tag(in[8]))return -2;
   tri[nt++]=(Face){(int)in[0],(int)in[1],(int)in[2],in[3]!=0,in[4],(int)in[5],{(int)in[6],(int)in[7],(int)in[8]},0};return 0;
 case LAB_BAR:
   if(i!=nbars||i>=2048||!nodeid(in[0])||!nodeid(in[1])||!nodeid(in[2])||!nodeid(in[3]))return -2;
   torsion[nbars++]=(DriveTorsion){(int)in[0],(int)in[1],(int)in[2],(int)in[3],0,0,in[8],in[9],{in[4],in[5]},{in[6],in[7]},0,0};return 0;
 case LAB_SLIDER:
   if(i!=nrail||i>=512||!nodeid(in[0])||!nodeid(in[1])||!nodeid(in[2]))return -2;
   rail[nrail++]=(Rail){(int)in[0],(int)in[1],(int)in[2],in[3],in[4],in[5],in[6]!=0,0};return 0;
 case LAB_ACTUATOR:
   if(i!=nact||i>=1024||!idx(in[0],s.nb)||!idx(in[4],5)||links[(int)in[0]].type<0)return -2;
   hyd[nact++]=(Actuator){(int)in[0],in[1],in[2],in[3],(int)in[4],links[(int)in[0]].rest,0};return 0;
 case LAB_WHEEL:
   if(i!=nw||i>=W||!nodeid(in[0])||!nodeid(in[1])||!nodeid(in[2])||!idx(in[3],65)||in[3]<3||
      !idx(in[4],nt)||!idx(in[5],nt+1)||in[4]+in[5]>nt||in[2]+in[3]*4>s.nn||!tag(in[12])||
      !(in[13]==-1||nodeid(in[13]))||!idx(in[11],3)||in[6]<.01f||in[7]<0)return -2;
   wheels[nw++]=(Wheel){(int)in[0],(int)in[1],(int)in[2],(int)in[3],(int)in[4],(int)in[5],
     in[6],in[7],in[8],in[9],in[10],(int)in[11],(int)in[12],(int)in[13],in[14],0,0,0,0,0,0,0};return 0;
 case LAB_ENGINE:
   motor.idle=in[0];motor.limit=in[1];motor.inertia=mx(.01f,in[2]);motor.friction=in[3];motor.viscous=in[4];
   motor.reverse=in[5];motor.capacity=mx(0,in[6]);motor.electric=in[7]!=0;return 0;
 case LAB_TORQUE:
   if(i!=motor.ncurve||i>=512)return -2;
   motor.curve[i][0]=in[0];motor.curve[i][1]=in[1];motor.ncurve++;return 0;
 case LAB_RATIO:
   if(i!=motor.ngears||i>=32||in[0]<=0)return -2;
   motor.gear[++motor.ngears]=in[0];return 0;
 case LAB_TERRAIN:{
   if(i!=nland||i>=LAND_LIMIT)return -2;
   V a=get3(0),b=get3(3),c=get3(6),q=unit(cross(sub(b,a),sub(c,a)));
   if(dot(q,q)<.8f)return -2;
   land[nland++]=(Terrain){{a,b,c},q,clip(in[9],0,4)};return 0;}
 default:return -1;
 }
}
static V centre(Wheel *w){return mul(add(nd[w->a].p,nd[w->b].p),.5f);}
static V axis(Wheel *w){return mul(unit(sub(nd[w->a].p,nd[w->b].p)),w->sign);}
static void load(int i,V force){nd[i].f=add(nd[i].f,force);}
#include "panels.h"
static float volume(Wheel *w){
 V origin=centre(w);float sum=0;
 for(int i=w->face;i<w->face+w->count;i++){
   Face t=tri[i]; V a=nd[t.a].p;
   normal[i]=cross(sub(nd[t.b].p,a),sub(nd[t.c].p,a));sum+=dot(sub(a,origin),normal[i]);
 }
 return sum/6;
}
int lab_start(float speed,float lift,float wall_distance,int self_collision){
 if(stage!=1||!__builtin_isfinite(speed)||!__builtin_isfinite(lift)||!__builtin_isfinite(wall_distance))return -1;
 if(drive_torsions(&s,torsion,nbars)||drive_prepare(&s))return -2;
 for(int i=0;i<s.nn;i++){
   if(mats[i].wheel>=nw)return -3;
   if(i>=s.first_dynamic){nd[i].p.z+=lift;nd[i].v.y=-speed;}
 }
 for(int j=0;j<nw;j++){
   Wheel *w=wheels+j;V p=centre(w),u=axis(w);
   w->volume=volume(w);w->omega=speed/w->radius;w->psi=w->pressure/6894.757f;
   if(ab(w->volume)<1e-8f)return -4;
   for(int i=w->first;i<w->first+w->rays*4;i++){
     V d=cross(u,sub(nd[i].p,p));
     nd[i].v=add(nd[i].v,mul(d,w->omega));
     w->spinInertia+=nd[i].mass*dot(d,d);
   }
 }
 vehicle_mass=kg;wall=wall_distance;self=self_collision;wheel_hits=close_ticks=0;init_wells();
 motor.current=motor.ngears?1:0;motor.av=motor.idle/RPM;
 boxes=0;
 for(int i=0;i<s.nn;i++)closeFaces[i].count=-1;
 for(int j=0;j<nland;j++)order[j]=j;
 if(nland)landBox(0,nland,0);
 clear_joints();stage=2;return 0;
}
/* Signed tetrahedral volume and an ideal-gas pressure difference. Triangle
 * winding is normalised against the initial volume to keep force outward. */
static void inflate(Wheel *w){
 float v=volume(w),ratio=clip(v/w->volume,.3f,3);
 float pressure=w->flat?0:mx(0,(101325+w->pressure)/ratio-101325);
 w->psi=pressure/6894.757f;
 float k=(w->volume<0?-1:1)*pressure*(1.f/6);
 for(int i=w->face;i<w->face+w->count;i++){
   Face t=tri[i];V f=mul(normal[i],k);load(t.a,f);load(t.b,f);load(t.c,f);
 }
}
int lab_puncture(int i){if(stage!=2||i<0||i>=nw)return -1;wake_part(wheels[i].a);wheels[i].flat=1;return 0;}
int lab_impulse(int i,float x,float y,float z){
 V j={x,y,z};if(stage!=2||i<s.first_dynamic||i>=s.nn||!valid_vec(j))return -1;
 wake_part(i);
 float speed=length(j)/nd[i].mass;
 if(mats[i].glass&&speed>5.5f)lab_fail(mats[i].glass);
 closing[i]=speed;contact_age[i]=.12f;
 nd[i].v=add(nd[i].v,divide(j,nd[i].mass));return 0;
}

static float engineTorque(float rpm){
 if(!motor.ncurve)return 0;
 for(int i=1;i<motor.ncurve;i++)if(rpm<=motor.curve[i][0]){
    float *a=motor.curve[i-1],*b=motor.curve[i];
    return a[1]+(b[1]-a[1])*clip((rpm-a[0])/mx(.1f,b[0]-a[0]),0,1);
 }
 return motor.curve[motor.ncurve-1][1];
}
static int mounted(const Wheel *w){
 return attached[w->a]&&attached[w->b]&&(w->arm<0||attached[w->arm]);
}
static int driven(const Wheel *w){return mounted(w)&&w->ratio!=0&&(w->shaft<0||!links[w->shaft].broken);}
static void power(int request){
 float avg=0;int count=0;
 for(int j=0;j<nw;j++){
   Wheel *w=wheels+j;V p=centre(w),ax=axis(w),v=mul(add(nd[w->a].v,nd[w->b].v),.5f);
   float inertia=0,angular=0;
   for(int i=w->first;i<w->first+w->rays*4;i++){
     V r=cross(ax,sub(nd[i].p,p));
     inertia+=nd[i].mass*dot(r,r);
     angular+=nd[i].mass*dot(sub(nd[i].v,v),r);
   }
   w->spinInertia=mx(.001f,inertia);w->omega=angular/w->spinInertia;
   if(driven(w)){avg+=w->omega*w->ratio;count++;}
 }
 if(count)avg/=count;
 float rpm=motor.av*RPM,throttle=ctrl[1];
 if((failed&2)&&!(failed&1)){
   coolant+=s.dt*(.09f+.56f*throttle);
   throttle*=clip(1-(coolant-102)*.025f,.38f,1);
   if(coolant>=124)lab_fail(1);
 }
 motor.shift=mx(0,motor.shift-s.dt);
 int g=motor.current;
 if(request!=99)g=request;
 else if(motor.ngears){
   if(g<=0)g=1;
   if(!motor.shift){
     if(rpm>.9f*motor.limit&&g<motor.ngears&&avg*motor.gear[g]*RPM>.8f*motor.limit)g++;
     else if(rpm<.36f*motor.limit&&g>1&&avg*motor.gear[g-1]*RPM<motor.limit*.82f)g--;
   }
 }
 if(g>motor.ngears||g< -1)g=0;
 if(g!=motor.current){motor.current=g;motor.shift=.18f;}
 float ratio=g<0?motor.reverse:motor.gear[g];
 float drag=motor.friction+motor.viscous*ab(motor.av);
 float available=engineTorque(rpm);
 float idle=clip((motor.idle-rpm)*.012f,0,1);
 float torque=(rpm>=motor.limit?0:mx(idle,throttle)*available)-drag;
 float engage=clip(1-motor.shift/.18f,0,1);
 if(!motor.electric)engage*=clip((rpm-motor.idle)*.0025f+.08f*throttle,0,1);
 float capacity=motor.capacity*engage;
 float clutch=count&&ratio?clip((motor.av-avg*ratio)*12,-capacity,capacity):0;
 if(failed&1){clutch=0;motor.av=0;}
 else if(motor.electric){motor.av=ab(avg*ratio);clutch=torque*engage;}
 else motor.av=mx(motor.idle/RPM,motor.av+s.dt*(torque-clutch)/mx(.01f,motor.inertia));
 motor.torque=clutch;
 for(int j=0;j<nw;j++){
   Wheel *w=wheels+j;
   if(!mounted(w)){w->torque=0;continue;}
   float drive=0;
   if(driven(w)){
     drive=clutch*ratio*w->ratio*.95f/count;
     if(w->lock)drive+=clip((avg/w->ratio-w->omega)*(w->lock==1?8:150),-900,900);
   }
   float brake=w->brake*ctrl[2]+w->parking*ctrl[3];
   float applied=drive-clip(drive+w->omega*w->spinInertia*(30+150*ctrl[3]),-brake,brake);
   w->torque=applied;
   if(ab(applied)<1e-6f)continue;
   V p=centre(w),ax=axis(w),total=ZERO;
   float denom=0;
   for(int k=0;k<2*w->rays;k++){
     int i=w->first+k+(k>=w->rays?2*w->rays:0);
     V arm=cross(ax,sub(nd[i].p,p));denom+=dot(arm,arm);
   }
   for(int k=0;k<2*w->rays;k++){
     int i=w->first+k+(k>=w->rays?2*w->rays:0);
     V f=mul(cross(ax,sub(nd[i].p,p)),applied/mx(.001f,denom));
     load(i,f);total=add(total,f);
   }
   if(w->arm>=0){
     V r=cross(ax,sub(nd[w->arm].p,p));
     V reaction=mul(r,-applied/mx(.003f,dot(r,r)));
     load(w->arm,reaction);total=add(total,reaction);
   }
   load(w->a,mul(total,-.5f));load(w->b,mul(total,-.5f));
 }
}
static void actuate(void){
 float time=s.steps*s.dt;
 for(int i=0;i<nramp;){
   Ramp r=ramps[i];float q=time*r.dt;
   if(q>=1){links[r.id].rest=r.end;ramps[i]=ramps[--nramp];continue;}
   links[r.id].rest=r.start+(r.end-r.start)*q;i++;
 }
 for(int i=0;i<nact;i++){
   Actuator *a=hyd+i;
   float command=ctrl[a->signal];
   if(!a->signal)command/=1+.0048f*road_speed*road_speed;
   float delta=command*a->factor-a->state;
   a->state+=clip(delta,-s.dt*a->in,s.dt*a->out);
   if(!links[a->id].broken)links[a->id].rest=a->initial*(1+a->state);
 }
 for(int i=0;i<nrail;i++){
   Rail *r=rail+i;if(r->broken)continue;
   DriveNode *a=nd+r->a,*b=nd+r->b,*c=nd+r->c;
   V d=sub(c->p,b->p);float k=dot(sub(a->p,b->p),d)/mx(dot(d,d),1e-10f);
   if(r->capped)k=clip(k,0,1);
   if(k<-.2f||k>1.2f){r->broken=1;continue;}
   V diff=sub(add(b->p,mul(d,k)),a->p);float z=length(diff);
   if(z<=r->tol)continue;
   V dv=sub(add(mul(b->v,1-k),mul(c->v,k)),a->v);
   V f=mul(diff,r->spring*(z-r->tol)/z+dot(dv,diff)*.22f*sq(a->mass*r->spring)/(z*z+1e-12f));
   if(length(f)>r->strength){r->broken=1;continue;}
   load(r->a,f);load(r->b,mul(f,k-1));load(r->c,mul(f,-k));
 }
}
/* Follow the largest connected assembly. Detached bodies still collide,
 * but their motion must not steer the camera, speedometer or gearbox.
 * Rebuild only on fractures, including the pivots of open closures. */
static float mass_sum[N];
static int root_of(int i){
 while(i!=parent[i]){parent[i]=parent[parent[i]];i=parent[i];}
 return i;
}
static void join_parts(int a,int b){
 a=root_of(a);b=root_of(b);if(a==b)return;
 if(mass_sum[a]<mass_sum[b]){int t=a;a=b;b=t;}
 parent[b]=a;mass_sum[a]+=mass_sum[b];
}
static void find_vehicle(void){
 for(int i=0;i<s.nn;i++){parent[i]=i;mass_sum[i]=nd[i].mass;}
 for(int i=0;i<s.nb;i++)if(!links[i].broken&&!disengaged[i])join_parts(links[i].a,links[i].b);
 for(int i=0;i<4;i++){
   Joint *j=joint+i;
   if(j->present&&j->mode!=5)for(int k=0;k<2;k++)join_parts(j->ref[k],j->ref[3+k]);
 }
 int body=0;
 for(int i=1;i<s.nn;i++)if(parent[i]==i&&mass_sum[i]>mass_sum[body])body=i;
 body=root_of(body);
 vehicle_mass=0;sleepers=0;
 for(int i=0;i<s.nn;i++){
   parent[i]=root_of(i);
   if(parent[i]==i)rest_state[i]=(Rest){.delay=.4f};
   attached[i]=parent[i]==body;
   if(attached[i])vehicle_mass+=nd[i].mass;
 }
}
static void damage(void){
 if(s.broken==seen_breaks)return;
 for(int i=0;i<s.nb;i++)if(links[i].broken&&family[i])family_broken[family[i]]=1;
 for(int i=0;i<s.nb;i++)if(family_broken[family[i]])fracture(&s,links+i);
 for(int j=0;j<nt;j++){
   Face *f=tri+j;
   for(int k=0;k<3;k++)if(f->link[k]>=0&&links[f->link[k]].broken)f->inactive=1;
 }
 for(int i=0;i<s.nb;i++)if(links[i].broken){
   int a=mats[links[i].a].wheel;
   if(a>=0&&a==mats[links[i].b].wheel)wheels[a].flat=1;
 }
 find_vehicle();seen_breaks=s.broken;
}

/* Mesh contact uses barycentric weights. Dynamic faces receive the opposite
 * impulse with the same weights. Use a sorted X broad phase for self contact. */
/* Reconstructed one-sided triangle narrow phase from the supplied revision.
 * The original mesh stores the last edge as A-C. The public terrain API
 * takes CCW vertices, so we reverse the last two corners at that boundary. */
static float triangle_hit(V a,V b,V c,V origin,V dir,float distance){
 V u=sub(b,a),v=sub(a,c),n=cross(u,v),offset=sub(origin,a);
 float num=dot_left(offset,n),den=0.f-dot_right(dir,n);
 if(!(num>=0&&num<=distance*den))return distance;
 float t=num/mx(1.e-25f,den);
 V edge=cross(n,add(offset,mul(dir,t)));
 float s0=dot_left(edge,v),s1=dot_right(edge,u);
 return s0>=0&&s1>=0&&s0+s1<=dot(n,n)?mn(distance,t):distance;
}
double lab_ray(float ox,float oy,float oz,float dx,float dy,float dz,double limit){
 V o={ox,oy,oz},v={dx,dy,dz};
 if(limit<0||!__builtin_isfinite(limit)||!valid_vec(o)||!valid_vec(v)||!(dot(v,v)>0))return -1;
 v=divide(v,length(v));
 union {float f;unsigned bits;} end={(float)limit};
 if(end.f<__builtin_inff())++end.bits;
 for(int i=0;i<nland;i++){
   V *p=land[i].p;
   end.f=triangle_hit(p[0],p[2],p[1],o,v,end.f);
 }
 return end.f<=limit?(double)end.f:limit;
}
static int bary(V p,V a,V b,V c,float *w){
 V u=sub(b,a),v=sub(c,a),d=sub(p,a);
 float uu=dot(u,u),uv=dot(u,v),vv=dot(v,v),du=dot(d,u),dv=dot(d,v);
 float det=uu*vv-uv*uv;if(det<=1e-15f)return 0;
 w[1]=(du*vv-dv*uv)/det;w[2]=(dv*uu-du*uv)/det;w[0]=1-w[1]-w[2];
 return w[0]>=0&&w[1]>=0&&w[2]>=0;
}
static int sorted[N],nsort;
static int adjacent(int a,int b){return a==b||(nearby[a][b>>3]&(1<<(b&7)));}
static void init_wells(void){
 static unsigned char shell[N];for(int i=0;i<s.nn;i++)shell[i]=0;
 for(int j=0;j<nt;j++){
   Face *t=tri+j;if(t->collision&&t->wheel<0)shell[t->a]=shell[t->b]=shell[t->c]=1;
 }
 /* Include unmeshed structural supports tied to several body vertices. */
 for(int k=0;k<s.nb;k++){
   int a=links[k].a,b=links[k].b;
   if(shell[a]==1&&shell[b]!=1&&shell[b]<5)shell[b]=shell[b]?shell[b]+1:2;
   if(shell[b]==1&&shell[a]!=1&&shell[a]<5)shell[a]=shell[a]?shell[a]+1:2;
 }
 for(int j=0;j<nw;j++){
   Wheel *w=wheels+j;WheelWell *guard=wells+j;guard->count=0;
   V u=unit(sub(nd[w->a].p,nd[w->b].p)),c=centre(w);
   float outer=dot(sub(nd[w->first+w->rays].p,c),u);
   float inner=dot(sub(nd[w->first+2*w->rays].p,c),u);
   guard->offset=.5f*(outer+inner);
   guard->half=.5f*ab(outer-inner);
   if(guard->half<.005f)continue;
   c=add(c,mul(u,guard->offset));
   for(int i=0;i<s.nn;i++){
     if(mats[i].wheel>=0||(shell[i]!=1&&!mats[i].self&&!(shell[i]>=4&&mats[i].collision))||adjacent(i,w->a)||adjacent(i,w->b))continue;
     V q=sub(nd[i].p,c);float z=dot(q,u);
     if(ab(z)<guard->half+.009f&&dot(q,q)-z*z<(w->radius+.009f)*(w->radius+.009f))continue;
     guard->ids[guard->count++]=(unsigned short)i;
   }
 }
}
/* Analytic contact against the swept tread, independent of wheel spin.
 * The axle gradients include tilt so a sidewall hit also loads the
 * suspension. Equal and opposite normal impulses preserve momentum.
 * Use a narrow anticipatory band and limited recovery speed on deep hits. */
static void wheel_contact(float dt){
 for(int j=0;j<nw;j++){
   Wheel *w=wheels+j;WheelWell *g=wells+j;if(!g->count)continue;
   int a=w->a,b=w->b;V abv=sub(nd[a].p,nd[b].p);
   float len=length(abv);if(len<.02f)continue;
   V u=divide(abv,len),c=add(centre(w),mul(u,g->offset));
   const float skin=.005f,reach=.025f;
   float outer=w->radius+reach,h=g->half+reach,limit2=outer*outer+h*h;
   for(int l=0;l<g->count;l++){
     int i=g->ids[l];V q=sub(nd[i].p,c);float q2=dot(q,q);
     if(q2>limit2)continue;
     float z=dot(q,u);if(ab(z)>h)continue;
     V r=sub(q,mul(u,z));float rr=dot(r,r);if(rr>outer*outer)continue;
     float radius=sq(rr),axial=ab(z)-g->half,radial=radius-w->radius;
     float edge=mn(.010f,g->half*.3f);
     float x=mx(0,axial+edge),y=mx(0,radial+edge),corner=sq(x*x+y*y);
     float gap=corner+mn(0,mx(radial,axial)+edge)-edge;
     if(gap>reach)continue;
     if(gap<.015f)close_ticks=8;
     float side=corner>1e-7f?x/corner:(axial>radial?1:0);
     float tread=corner>1e-7f?y/corner:1-side;
     if(z<0)side=-side;
     V radialN=divide(r,mx(radius,.00001f));
     V n=add(mul(u,side),mul(radialN,tread));
     V tilt=mul(radialN,(side*radius-tread*(z+g->offset))/len);
     V da=sub(tilt,mul(n,.5f)),db=sub(mul(n,-.5f),tilt);
     float vn=dot(n,nd[i].v)+dot(da,nd[a].v)+dot(db,nd[b].v);
     float target=gap>skin?(skin-gap)/dt:mn(6.f,(skin-gap)*.31f/dt);
     if(vn>=target)continue;
     float mi=i<s.first_dynamic?0:1/nd[i].mass,ma=a<s.first_dynamic?0:1/nd[a].mass,mb=b<s.first_dynamic?0:1/nd[b].mass;
     float k=mi+ma*dot(da,da)+mb*dot(db,db);if(k<1e-9f)continue;
     wake_contact(i,a,-vn);
     float impulse=(target-vn)/k;
     nd[i].v=add(nd[i].v,mul(n,impulse*mi));
     nd[a].v=add(nd[a].v,mul(da,impulse*ma));nd[b].v=add(nd[b].v,mul(db,impulse*mb));
     wheel_hits++;self_hits++;
   }
 }
}
static void self_contact(float dt){
 for(int i=1;i<nsort;i++){
   int a=sorted[i],j=i;
   while(j>0&&nd[sorted[j-1]].p.x>nd[a].p.x){sorted[j]=sorted[j-1];--j;} sorted[j]=a;
 }
 const float skin=.008f;
 for(int j=0;j<nt;j++){
   Face *t=tri+j;if(!t->collision||t->inactive)continue;
   V a=nd[t->a].p,b=nd[t->b].p,c=nd[t->c].p;
   float lo=mn(a.x,mn(b.x,c.x))-skin,hi=mx(a.x,mx(b.x,c.x))+skin;
   float y0=mn(a.y,mn(b.y,c.y))-skin,y1=mx(a.y,mx(b.y,c.y))+skin;
   float z0=mn(a.z,mn(b.z,c.z))-skin,z1=mx(a.z,mx(b.z,c.z))+skin;
   int l=0,h=nsort;while(l<h){int mid=(l+h)/2;if(nd[sorted[mid]].p.x<lo)l=mid+1;else h=mid;}
   for(int q=l;q<nsort;q++){
     int i=sorted[q]; V p=nd[i].p;
     if(p.x>hi)break;
     if(p.y<y0||p.y>y1||p.z<z0||p.z>z1||adjacent(i,t->a)||adjacent(i,t->b)||adjacent(i,t->c))continue;
     V n=unit(cross(sub(b,a),sub(c,a)));float d=dot(sub(p,a),n),w[3];
     if(ab(d)>=skin||!bary(p,a,b,c,w))continue;
     if(d<0)n=mul(n,-1);
     int ids[3]={t->a,t->b,t->c};float inverse=1/nd[i].mass;V rel=nd[i].v;
     for(int k=0;k<3;k++){
       int id=ids[k];rel=sub(rel,mul(nd[id].v,w[k]));
       if(id>=s.first_dynamic)inverse+=w[k]*w[k]/nd[id].mass;
     }
     float vn=dot(rel,n),jn=mx(0,(skin-ab(d))*.18f/dt-vn)/inverse;
     if(jn>0)wake_contact(i,t->a,-vn);
     V tangent=sub(rel,mul(n,vn));V impulse=sub(mul(n,jn),mul(tangent,mn(1/inverse,jn*.35f/(length(tangent)+1e-8f))));
     nd[i].v=add(nd[i].v,divide(impulse,nd[i].mass));
     for(int k=0;k<3;k++){
       int id=ids[k];if(id>=s.first_dynamic)nd[id].v=sub(nd[id].v,mul(impulse,w[k]/nd[id].mass));
     }
     if(jn>0)self_hits++;
   }
 }
}
static void road(int i,V n,float depth,float mu){
 DriveNode *a=nd+i;Material *m=mats+i;
 float vn=dot(a->v,n);
 V slip=sub(a->v,mul(n,vn));
 float k=mn(m->kind==2?830000.f:2300000.f,.4f*a->mass*s.hz*s.hz);
 float damper=sq(k*a->mass)*(m->kind==2?.8f:1.1f);
 float normalForce=mx(0,depth*k-vn*damper);
 float limit=mn(mu*m->mu*normalForce/(length(slip)+.0001f),a->mass*s.hz*.7f);
 load(i,sub(mul(n,normalForce),mul(slip,limit)));
 if(m->kind==2 && m->wheel>=0 && m->wheel<4 && n.z>.15f){
    work[m->wheel]+=limit*dot(slip,slip);vertical[m->wheel]+=normalForce*n.z;
 }
 if(normalForce>0){
   support_load(i,normalForce*n.z);
   if(m->glass&&-vn>5.5f)lab_fail(m->glass);
   impact_sum=add(impact_sum,mul(n,normalForce*s.dt/mx(kg,1)));
   if(m->wheel<0){
     shock=mx(shock,-vn);
     if(-vn>1.5f){closing[i]=mx(-vn,contact_age[i]>0?closing[i]:0);contact_age[i]=.13f;}
   }
 }
 if(m->wheel>=0)wheels[m->wheel].load+=normalForce*mx(0,n.z);
}
/* Sliding terrain window. Heights are in metres relative to the spawn
 * origin. The two triangles in each cell share the SW-NE diagonal. */
static float grid[256*256],gx,gy,grip;
float *lab_field(float x,float y,float metres,float friction){
 if(!__builtin_isfinite(x)||!__builtin_isfinite(y)||!__builtin_isfinite(metres)||!__builtin_isfinite(friction)||metres<.01f)return 0;
 gx=x;gy=y;gstep=metres;grip=clip(friction,.01f,4);return grid;
}
static int sample_field(V p,V *out,float *height){
 float x=(p.x-gx)/gstep,y=(p.y-gy)/gstep;
 if(!(x>=0&&x<255&&y>=0&&y<255))return 0;
 int a=(int)x,b=(int)y;float *h=grid+256*b+a; x-=a;y-=b;
 if(h[0]<-1.e6f||h[1]<-1.e6f||h[256]<-1.e6f||h[257]<-1.e6f)return 0;
 float dx=x>y?h[1]-h[0]:h[257]-h[256],dy=x>y?h[257]-h[1]:h[256]-h[0];
 *height=h[0]+x*dx+y*dy;*out=unit((V){-dx,-dy,gstep});return 1;
}
static void field_contact(int i,V p,float skin){
 V n;float z;
 if(!sample_field(p,&n,&z)||p.z>z+skin*4)return;
 float d=(z-p.z)*n.z+skin;
 if(d>0){road(i,n,d,grip);mesh_hits++;}
}
/* The compliant contact handles light scrapes. At the compression limit
 * enforce a unilateral stop. Project only the excess penetration and remove
 * inward velocity without turning the overlap into a launch spring. */
static void barrier(int i,V n,float gap,float skin,float mu){
 const float stop=-.012f;
 if(gap<stop){
   DriveNode *a=nd+i;
   a->p=add(a->p,mul(n,stop-gap));position_error[i]=ZERO;
   float vn=dot(n,a->v);
   if(vn<0){
     V t=sub(a->v,mul(n,vn));
     float f=mn(1,mu*mats[i].mu*(-vn)/(length(t)+.00001f));
     a->v=mul(t,1-f);
     impact_sum=add(impact_sum,mul(n,-vn*a->mass/mx(kg,1)));
     if(mats[i].glass&&-vn>5.5f)lab_fail(mats[i].glass);
     if(mats[i].wheel<0&&-vn>1.5f){
       shock=mx(shock,-vn);closing[i]=mx(-vn,contact_age[i]>0?closing[i]:0);contact_age[i]=.13f;
     }
   }
   gap=stop;
 }
 road(i,n,skin-gap,mu);
}
static void faceContact(int i,V p,float skin,Terrain *t){
 p=nd[i].p;
 float d=dot(t->normal,sub(p,t->p[0])),w[3];
 if(d>=skin||d<-.15f||!bary(p,t->p[0],t->p[1],t->p[2],w))return;
 /* Reject the far side of a thin obstacle. A new triangle can accept an
    incoming node only from the front, or as a continuation across an edge. */
 int prev=last_surface[i],id=(int)(t-land);
 if(d<-.002f&&prev!=id){
   float old=d-dot(nd[i].v,t->normal)*s.dt;
   if(old<-.002f&&(prev<0||dot(land[prev].normal,t->normal)<.85f))return;
 }
 last_surface[i]=id;
 barrier(i,t->normal,d,skin,t->mu);mesh_hits++;
}
/* Each list covers a 50 cm cube with an extra 15 cm on each side.
   Overflow uses direct traversal without dropping a contact. */
static void staticContact(int i,V p,float skin){
 Proximity *c=closeFaces+i;
 V move=sub(p,c->p);
 if(last_surface[i]>=0){
   Terrain *t=land+last_surface[i];
   if(ab(dot(t->normal,sub(p,t->p[0])))>.16f)last_surface[i]=-1;
 }
 if(c->count>=0&&ab(move.x)<.25f&&ab(move.y)<.25f&&ab(move.z)<.25f){
  for(int j=0;j<c->count;j++)faceContact(i,p,skin,land+c->ids[j]);
  return;
 }
 c->count=0;c->p=p;
 for(int k=0;k<boxes;){
  LandBox *box=tree+k++;
  if(p.x<box->lo.x-.401f||p.x>box->hi.x+.401f||p.y<box->lo.y-.401f||p.y>box->hi.y+.401f||p.z<box->lo.z-.401f||p.z>box->hi.z+.401f){k=box->end;continue;}
  for(int j=box->first;j<box->first+box->count;j++){
   Terrain *t=land+order[j];
   V a=t->p[0],b=t->p[1],d=t->p[2];
   if(p.x<mn(a.x,mn(b.x,d.x))-.401f||p.x>mx(a.x,mx(b.x,d.x))+.401f||
      p.y<mn(a.y,mn(b.y,d.y))-.401f||p.y>mx(a.y,mx(b.y,d.y))+.401f||
      p.z<mn(a.z,mn(b.z,d.z))-.401f||p.z>mx(a.z,mx(b.z,d.z))+.401f)continue;
   if(c->count>=0&&c->count<64)c->ids[c->count++]=order[j];else c->count=-1;
   faceContact(i,p,skin,t);
  }
 }
}
/* An air tyre has a continuous contact patch. Sampling only its discrete
   vertices makes the effective radius oscillate once per ray, and launches
   the car on smooth roads. Apply patch loads to the tread, not the chassis.
   Rim strikes and obstacle contacts still use the individual nodes. */
static int tyre_patch(int j){
 Wheel *w=wheels+j;WheelWell *g=wells+j;
 V axle=axis(w),c=add(centre(w),mul(axle,g->offset*w->sign)),n={0,0,1};
 float h=0,mu=1;
 if(gstep>0){if(!sample_field(c,&n,&h))return 0;mu=grip;}
 float tilt=dot(axle,n),flat=w->flat?.77f:1.f;
 if(ab(tilt)>.72f)return 0;
 float radius=w->radius*flat,reach=radius*sq(mx(0,1-tilt*tilt))+.56f*g->half*ab(tilt);
 float depth=reach-(c.z-h)*n.z;
 if(depth<=0)return 1;
 int a=w->first+w->rays,b=a+2*w->rays;
 /* Use the velocity at exactly the points where friction acts. The
    spindle velocity has a phase lag through the spokes and feeds energy
    back into the wheel when used as a tread velocity. */
 float weights[128],sum=0;
 for(int i=a;i<b;i++){
   V q=sub(nd[i].p,c);
   float t=mx(0,1.f-(dot(q,n)+reach)/(.15f*w->radius));
   weights[i-a]=t*t;sum+=t*t;
 }
 if(sum<.001f)return 0;
 V v=ZERO;float inverse=0;
 for(int i=a;i<b;i++)if(weights[i-a]>0){
   float q=weights[i-a]/sum;
   v=add(v,mul(nd[i].v,q));inverse+=q*q/nd[i].mass;
 }
 float vn=dot(n,v),k=clip(278000.f*(w->pressure/193000.f)*flat,85000,420000);
 float damper=.58f*sq(k*clip(kg/nw,60,1350));
 float loadN=clip(k*depth-damper*vn,0,kg*65.f/nw);
 if(loadN<=0)return 1;
 V slip=sub(v,mul(n,vn));
 float smooth=.15f+.012f*ab(w->omega*radius);
 float friction=mn(mu*mats[a].mu*loadN/sq(dot(slip,slip)+smooth*smooth),.65f*s.hz/inverse);
 V f=sub(mul(n,loadN),mul(slip,friction));
 for(int i=a;i<b;i++)if(weights[i-a]>0)load(i,mul(f,weights[i-a]/sum));
 support_load(a,loadN*n.z);
 w->load+=loadN;
 if(j<4){work[j]+=friction*dot(slip,slip);vertical[j]+=loadN*n.z;}
 if(gstep>0)mesh_hits++;else floor_hits++;
 return 1;
}
static void contact(void){
 int patch[W];
 for(int j=0;j<nw;j++){wheels[j].load=0;patch[j]=tyre_patch(j);}
 for(int i=s.first_dynamic;i<s.nn;i++){
   if(!mats[i].collision||(mats[i].glass!=4&&(mats[i].glass&failed)))continue;
   V p=nd[i].p;float skin=mats[i].kind==2?.004f:.009f;
   if(mats[i].kind!=2||mats[i].wheel<0||!patch[mats[i].wheel]){
     if(gstep>0)field_contact(i,p,skin);else if(p.z<skin){road(i,(V){0,0,1},skin-p.z,1);floor_hits++;}
   }
   if(wall>0&&ab(p.x)<24+skin&&p.z<1.97f+skin&&p.y<skin-wall&&p.y> -wall-.66f){barrier(i,(V){0,1,0},p.y+wall,skin,.55f);wall_hits++;}
   if(boxes)staticContact(i,p,skin);
 }
 int period=(int)mx(1,s.hz/2000);
 if(self){
   int check=s.steps%(unsigned)period==0;
   if(check)self_contact(period*s.dt);
   if(close_ticks||check){
     float dt=(close_ticks?1:period)*s.dt;
     if(close_ticks)--close_ticks;
     wheel_contact(dt);
   }
 }
}
/* Beam damping alone only sees length changes. After links fracture
 * an almost free hinge can oscillate without changing any beam lengths.
 * Dissipate that residual motion relative to each assembly's mass centre
 * only while it is supported and moving slowly. Real flight, tumbling,
 * wheel spin and commanded movement must finish before sleeping. */
static void settle(void){
 float dt=8*s.dt;
 /* Finish powered panel travel and the latch spring blend before sleep. */
 for(int k=0;k<4;k++){
   Joint *j=joint+k;
   if(j->present&&(j->mode==2||j->blend>0||
      (j->mode==1&&(ab(j->stop-j->angle)>.008f||ab(j->omega)>.08f))))
     wake_part(j->ref[0]);
 }
 for(int i=0;i<s.nn;i++){
   Rest *r=rest_state+parent[i];
   V v=nd[i].v;
   float v2=dot(v,v);
   r->momentum=add(r->momentum,mul(v,nd[i].mass));
   r->energy+=v2*nd[i].mass;r->peak=mx(r->peak,v2);
 }
 for(int i=0;i<s.nn;i++)if(parent[i]==i){
   Rest *r=rest_state+i;
   float mass=mx(.001f,mass_sum[i]);
   r->momentum=divide(r->momentum,mass);
   float bulk=dot(r->momentum,r->momentum),mean=r->energy/mass;
   int supported=r->support>8*.2f*mass*ab(s.gravity);
   int motor_input=attached[i]&&ctrl[1]>.002f&&!(failed&1);
   r->delay=mx(0,r->delay-dt);r->blend=0;
   if(!supported||motor_input||r->delay>0||bulk>.32f*.32f||mean>2.25f){
     if(r->asleep)wake_part(i);
     r->quiet=0;
   }else if(!r->asleep){
     r->blend=mn(.1f,dt*9);
     if(bulk<.035f*.035f&&mean<.08f*.08f&&r->peak<.65f*.65f)r->quiet+=dt;
     else r->quiet=0;
     if(r->quiet>.32f){r->asleep=1;r->blend=0;++sleepers;}
   }
   r->energy=r->peak=r->support=0;
 }
 for(int i=s.first_dynamic;i<s.nn;i++){
   Rest *r=rest_state+parent[i];
   if(r->blend>0)nd[i].v=add(nd[i].v,mul(sub(r->momentum,nd[i].v),r->blend));
 }
}
static void aero(void){
 for(int j=0;j<nt;j++){
   Face *f=tri+j;if(!f->drag||f->inactive||f->wheel>=0)continue;
   DriveNode a=nd[f->a],b=nd[f->b],c=nd[f->c];
   V area=cross(sub(b.p,a.p),sub(c.p,a.p)), wind=mul(add(a.v,add(b.v,c.v)),1.f/3);
   float speed=dot(unit(area),wind);
   V drag=mul(area,-.10208f*speed*ab(speed)*clip(f->drag*.01f,0,4));
   load(f->a,drag);load(f->b,drag);load(f->c,drag);
 }
}
int lab_step(int ticks,float throttle,float steering,float brake,float park,int gear){
 if(stage!=2||ticks<0||ticks>2000000||!__builtin_isfinite(throttle)||!__builtin_isfinite(steering)||
    !__builtin_isfinite(brake)||!__builtin_isfinite(park))return -1;
 if(seen_breaks&&(clip(steering,-1,1)!=ctrl[0]||clip(brake,0,1)!=ctrl[2]||clip(park,0,1)!=ctrl[3]||
     (throttle>.002f&&!(failed&1))||(gear!=99&&gear!=motor.current))){
   for(int i=0;i<s.nn;i++)if(attached[i]){wake_part(i);break;}
 }
 ctrl[0]=clip(steering,-1,1);ctrl[1]=clip(throttle,0,1);ctrl[2]=clip(brake,0,1);ctrl[3]=clip(park,0,1);
 if(!s.steps){nsort=0;for(int i=s.first_dynamic;i<s.nn;i++)if(mats[i].self)sorted[nsort++]=i;}
 ticks*=substeps;
 for(int tick=0;tick<ticks;tick++){
   drive_integrate(&s);
   for(int i=0;i<s.first_dynamic;i++)nd[i].f=ZERO;
   for(int j=0;j<4;j++)work[j]=vertical[j]=0;
   shock*=1-18*s.dt;
   impact_sum=mul(impact_sum,1-8*s.dt);
   contact();
   pulse=mx(pulse*(1-5*s.dt),length(impact_sum));
   for(int j=0;j<4;j++){
     float blend=mn(1,40*s.dt);
     watts[j]+=blend*(work[j]-watts[j]);
     weight[j]+=blend*(vertical[j]-weight[j]);
   }
   if(!(s.steps&7)){
     V speed=ZERO;
     for(int i=0;i<s.nn;i++){
       if(attached[i])speed=add(speed,mul(nd[i].v,nd[i].mass));
       if(contact_age[i]>0)contact_age[i]-=8*s.dt;
     }
     road_speed=sq(speed.x*speed.x+speed.y*speed.y)/mx(1,vehicle_mass);
     monitor();
   }
   actuate();hinge_forces();drive_forces(&s);damage();
   for(int i=0;i<nw;i++)inflate(wheels+i);
   power(gear);aero();
   if(seen_breaks&&!(s.steps&7))settle();
   for(int i=0;i<s.nn;i++){
     if(!valid_vec(nd[i].p)||!valid_vec(nd[i].v)||!valid_vec(nd[i].f)||dot(nd[i].v,nd[i].v)>4e6f){
       stage=-1;return -(100+i);
     }
     if(sleepers&&rest_state[parent[i]].asleep){
       nd[i].v=nd[i].f=position_error[i]=ZERO;
     }
   }
 }
 return 0;
}
float *lab_pose(void){
 for(int i=0;i<s.nn;i++){
   float *o=pose+6*i;V p=nd[i].p,v=nd[i].v;
   o[0]=p.x;o[1]=p.y;o[2]=p.z;o[3]=v.x;o[4]=v.y;o[5]=v.z;
 }
 return pose;
}
unsigned char *lab_broken(void){for(int i=0;i<s.nb;i++)broken[i]=(unsigned char)links[i].broken;return broken;}
float *lab_status(void){
 V p=ZERO,v=ZERO;float lowest=1e30f;
 for(int i=0;i<s.nn;i++){
   if(!attached[i])continue;
   p=add(p,mul(nd[i].p,nd[i].mass));v=add(v,mul(nd[i].v,nd[i].mass));lowest=mn(lowest,nd[i].p.z);
 }
 p=divide(p,mx(vehicle_mass,.0001f));v=divide(v,mx(vehicle_mass,.0001f));
 state[0]=s.steps*s.dt;state[1]=p.x;state[2]=p.y;state[3]=p.z;state[4]=v.x;state[5]=v.y;state[6]=v.z;
 state[7]=3.6f*sq(v.x*v.x+v.y*v.y);state[8]=motor.av*RPM;state[9]=(float)motor.current;
 state[10]=(float)s.broken;state[11]=(float)wall_hits;state[12]=(float)self_hits;state[13]=(float)floor_hits;
 state[20]=(float)failed;state[21]=coolant;state[22]=shock;state[23]=mx(ctrl[2],ctrl[3]);
 for(int j=0;j<4;j++){state[24+j]=.001f*watts[j];state[28+j]=weight[j];}
 state[14]=kg;state[15]=lowest;state[16]=(float)s.steps/substeps;state[17]=(float)mesh_hits;state[18]=motor.torque;state[19]=s.energy;
 for(int j=0;j<nw;j++){
   Wheel *w=wheels+j;float *o=state+32+8*j;
   o[0]=w->omega;o[1]=w->psi;o[2]=w->torque;o[3]=w->load;o[4]=(float)w->flat;
   o[5]=w->radius;o[6]=(float)driven(w);o[7]=w->volume;
 }
 return state;
}
