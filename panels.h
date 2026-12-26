/* Two compliant pivots per closure. Transfer attachment forces to the
 * unibody. Internal beams, contacts and gravity stay active while it swings. */
typedef struct { V x,y,z,o; } Basis;
typedef struct {
 float resume[256],blend;
 int present,mode,ref[8],nodes[50],count,crossing[256],nc,group;
 float sign,stop,crush,span,angle,omega,age,kick;
 V seat[2],last[2],lever;
} Joint;
static Joint joint[4];
static unsigned char disengaged[B];
static float joint_data[12];
static Basis mount_frame(const Joint *j){
 V o=nd[j->ref[3]].p,x=unit(sub(nd[j->ref[4]].p,o)),z=unit(cross(x,sub(nd[j->ref[5]].p,o)));
 return (Basis){x,cross(z,x),z,o};
}
static V project_to(Basis b,V v){return (V){dot(v,b.x),dot(v,b.y),dot(v,b.z)};}
static V unproject(Basis b,V v){return add(add(mul(b.x,v.x),mul(b.y,v.y)),mul(b.z,v.z));}
static V transverse(V v,V axis){return sub(v,mul(axis,dot(axis,v)));}
static float swing_atan(float y,float x){
 float a=ab(x),b=ab(y),r=mn(a,b)/mx(.000001f,mx(a,b));
 float t=r*(.999866f+r*r*(-.3302995f+r*r*(.180141f+r*r*(-.085133f+r*r*.0208351f))));
 if(b>a)t=1.570796327f-t;if(x<0)t=3.14159265f-t;return y<0?-t:t;
}
static int member(const Joint *j,int i){
 for(int k=0;k<j->count;k++)if(j->nodes[k]==i)return 1;
 return 0;
}
static void clear_joints(void){
 for(int i=0;i<4;i++)joint[i]=(Joint){0};
 for(int i=0;i<s.nb;i++)disengaged[i]=0;
 s.detached=disengaged;
}
int lab_panel(int index){
 if(index<0||index>=4||stage!=2||s.steps||joint[index].present||!idx(in[12],51)||in[12]<3)return -1;
 Joint *j=joint+index;*j=(Joint){0};
 for(int k=0;k<8;k++){if(!nodeid(in[k]))return -2;j->ref[k]=(int)in[k];}
 if(!(ab(in[8])==1&&in[9]>.1f&&in[9]<2&&in[10]>0&&in[10]<1&&idx(in[11],s.nb+1)))return -2;
 j->sign=in[8];j->stop=in[9];j->crush=in[10];j->group=(int)in[11];
 for(int k=0;k<(int)in[12];k++){
   if(!nodeid(in[13+k])||in[13+k]<s.first_dynamic||member(j,(int)in[13+k]))return -2;
   j->nodes[j->count++]=(int)in[13+k];
 }
 for(int k=0;k<6;k++)if(member(j,j->ref[k])!=(k<3))return -3;
 for(int i=0;i<s.nb;i++)if(member(j,links[i].a)!=member(j,links[i].b)){
   if(j->nc>=256)return -4;j->crossing[j->nc++]=i;
 }
 Basis b=mount_frame(j);if(dot(b.z,b.z)<.9f)return -5;
 for(int i=0;i<2;i++){j->last[i]=nd[j->ref[i]].p;j->seat[i]=project_to(b,sub(j->last[i],b.o));}
 V axis=unit(sub(j->last[1],j->last[0]));
 V arm=transverse(sub(nd[j->ref[2]].p,j->last[0]),axis);
 if(length(arm)<.15f||!j->nc)return -5;
 j->lever=project_to(b,unit(arm));j->span=length(sub(nd[j->ref[6]].p,nd[j->ref[7]].p));
 j->present=1;return 0;
}
static void unlatch(Joint *j,int mode){
 if(j->blend>0){
   for(int k=0;k<j->nc;k++)links[j->crossing[k]].rest=j->resume[k];
   j->blend=0;
 }
 if(!j->mode){
   Basis b=mount_frame(j);
   for(int i=0;i<2;i++)j->last[i]=add(b.o,unproject(b,j->seat[i]));
   for(int i=0;i<j->nc;i++)disengaged[j->crossing[i]]=1;
 }
 j->mode=mode;j->age=0;
 /* Buckling changes a portion of the relative closing speed into swing.
  * The leading edge slides up the crushed front support or tail panel. */
 if(mode==3&&(j==joint||j==joint+3)){
   V tip=nd[j->ref[2]].p,root=nd[j->ref[0]].p;
   V relative=sub(nd[j->ref[2]].v,nd[j->ref[0]].v);
   float closing=dot(unit(sub(root,tip)),relative);
   float approach=dot(unit(sub(tip,root)),nd[j->ref[0]].v);
   j->kick=clip(.46f*closing+.48f*approach,0,16);
 }
 if(mode==3&&j->group)for(int i=0;i<j->nc;i++){
   int k=j->crossing[i];if(family[k]==j->group)fracture(&s,links+k);
 }
}
int lab_panel_command(int index,int mode){
 if(stage!=2||index<0||index>=4||!joint[index].present||mode<0||mode>2)return -1;
 Joint *j=joint+index;
 if(!mode&&!j->mode)return 0;
 if(j->mode==3)return -2;
 unlatch(j,mode==0?2:mode==1?1:4);return 0;
}
float *lab_panel_status(void){
 for(int i=0;i<4;i++){
  joint_data[i]=joint[i].angle*57.2957795f;
  joint_data[4+i]=joint[i].present?joint[i].mode:-1;
  joint_data[8+i]=joint[i].omega;
 }
 return joint_data;
}
static void couple(int a,int b,V f){load(a,f);load(b,mul(f,-1));}
static void hinge_forces(void){
 for(int i=0;i<4;i++){
  Joint *j=joint+i;if(!j->present)continue;
  int *r=j->ref;
  /* A hard impact knocks a panel off its open detent. */
  if((j->mode==1||j->mode==2)&&shock>5.0f)unlatch(j,4);
  /* A concentrated blow to the latch can pop a lid, independently
     of damage to the frame rails at the opposite end of the vehicle. */
  int struck=contact_age[r[2]]>0&&closing[r[2]]>15;
  if(j->mode!=3&&(struck||(j->group&&family_broken[j->group])||length(sub(nd[r[6]].p,nd[r[7]].p))<j->span*(1-j->crush)))unlatch(j,3);
  if(!j->mode){
   if(j->blend>0){
    float t=mn(1,s.dt/j->blend);
    for(int h=0;h<j->nc;h++){DriveBeam *a=links+j->crossing[h];a->rest+=t*(j->resume[h]-a->rest);}
    j->blend=mx(0,j->blend-s.dt);
   }
   continue;
  }
  Basis frame=mount_frame(j);j->age+=s.dt;
  V goal[2];
  for(int k=0;k<2;k++){
   goal[k]=add(frame.o,unproject(frame,j->seat[k]));
   V vel=divide(sub(goal[k],j->last[k]),s.dt);j->last[k]=goal[k];
   V f=add(mul(sub(goal[k],nd[r[k]].p),310000),mul(sub(vel,nd[r[k]].v),630));
   couple(r[k],r[3+k],mul(f,mn(1,19500/mx(1,length(f)))));
  }
  V axis=mul(unit(sub(goal[1],goal[0])),j->sign);
  V v0=unproject(frame,j->lever),v1=transverse(sub(nd[r[2]].p,nd[r[0]].p),axis);
  float angle=swing_atan(dot(axis,cross(v0,v1)),dot(v0,v1));
  j->omega+=mn(1,200*s.dt)*(clip((angle-j->angle)*s.hz,-45,45)-j->omega);
  j->angle=angle;
  /* Powered handle, damped stops and passive lift on a released bonnet. */
  V tangent[50];float inertia=0,gravity=0;
  for(int k=0;k<j->count;k++){
   DriveNode *n=nd+j->nodes[k];V d=tangent[k]=cross(axis,sub(n->p,nd[r[0]].p));
   inertia+=n->mass*dot(d,d);gravity+=n->mass*d.z*s.gravity;
  }
  inertia=mx(.25f,inertia);
  float accel=-1.25f*j->omega;
  if(j->mode<=2)accel=clip(100*((j->mode==1?j->stop:0)-angle)-19*j->omega-gravity/inertia,-125,125);
  else {
   if(i==0){float w=dot(nd[r[3]].v,frame.y);accel+=mn(40,w*w*.09f);}
   if(j->mode==3&&j->age<.05f)accel+=j->kick*20;
  }
  if(angle<0)accel+=-950*angle-34*mn(0,j->omega);
  if(angle>j->stop)accel+=-1400*(angle-j->stop)-44*mx(0,j->omega);
  accel=clip(accel,-1800,1800);
  for(int k=0;k<j->count;k++){
   int id=j->nodes[k];couple(id,r[3+(k&1)],mul(tangent[k],nd[id].mass*accel));
  }
  if(j->mode==2&&ab(angle)<.012f&&ab(j->omega)<.22f&&j->age>.05f){
   for(int k=0;k<j->nc;k++){
    int h=j->crossing[k];DriveBeam *a=links+h;disengaged[h]=0;j->resume[k]=a->rest;
    a->previous=a->rest=length(sub(nd[a->a].p,nd[a->b].p));a->filter=0;
   }
   j->blend=.12f;j->mode=0;j->angle=j->omega=0;
  }
 }
}
