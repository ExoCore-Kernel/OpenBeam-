#include "reference.hpp"
#include "../native/engine.hpp"
using namespace native_beam;
extern "C" {
#include "../world.h"
}
static void ray_test(View engine){
 alignas(64) byte context[0x200]={};
 alignas(64) int tree[8]={0,0,0,0,0,0,0,0};
 struct {int base;short b,c;} index{0,1,2};
 Point v[3];unsigned short mat=0;
 float box[6]={-100,-100,-100,100,100,100};
 ptr(context+0x50,&index);ptr(context+0x58,v);ptr(context+0x60,&mat);
 ptr(context+0xf8,tree);ptr(context+0x100,box);
 put32(context+0x108,1);put32(context+0x114,0);ptr(context+0x128,tree+4);
 auto terrain=u64(base+0x155840);put64(base+0x155840,0);
 auto e=(byte*)engine.object;assert(u64(e+0x368)==0);ptr(e+0x368,context);
 std::mt19937 mt(717);
 auto sample=[&](){return (float(int(mt()%20001)-10000))/10000.f;};
 int hits=0,mismatch=0;
 for(int j=0;j<1000;j++){
   for(auto &x:v)x={sample()*3,sample()*3,sample()*3};
   assert(!lab_begin(1,0,0,8000,0));
   float *p=lab_buffer();memcpy(p,v,12);memcpy(p+3,v+2,12);memcpy(p+6,v+1,12);p[9]=1;
   assert(!lab_put(10,0));
   for(int k=0;k<100;k++){
     Point origin{sample(),sample(),sample()},dir{sample(),sample(),sample()};
     double limit=3+2*sample();
     double reference=engine.ray(origin,dir,limit,true);
     double c=lab_ray(origin.x,origin.y,origin.z,dir.x,dir.y,dir.z,limit);
     if(reference<limit)hits++;
     if(memcmp(&reference,&c,8)&&mismatch++<3)printf("difference %.12g vs %.12g\n",reference,c);
   }
 }
 put64(base+0x155840,terrain);put64(e+0x368,0);
 printf("100000 triangle queries, %d hits, %d bitwise differences\n",hits,mismatch);
 fflush(stdout);assert(hits>3000&&mismatch==0);
}
int main(int argc,char **argv){
 if(argc!=2)return 1;
 Reference r(argv[1]);
 static const unsigned rva[40]={
 0x21ef0,0x2bf30,0x26f60,0x26e40,0x27100,0x1f4a0,0x1f7f0,0x1f800,0x1f6e0,0x278f0,
 0x1fd10,0x270b0,0x222b0,0x299a0,0x297b0,0x1c820,0x1c5f0,0x278e0,0x270c0,0x270f0,
 0x270a0,0x13f60,0x1b5e0,0x26f40,0x26ec0,0x1fec0,0x13de0,0x26ab0,0x27850,0x200b0,
 0x1fee0,0x1fbe0,0x1a6d0,0x270d0,0x1f470,0x1f3f0,0x1fd20,0x27910,0x2bea0,0x12560};
 for(int i=0;i<8;i++){
  Owner owner((Factory)(base+0xa83e0),(Release)(base+0xa83b0),(Revision)(base+0xa8410));
  assert(owner);auto view=owner.view();auto obj=(byte*)view.object;
  auto t=(const byte*)&view.methods();assert(t==base+0x129d20);
  for(int j=0;j<40;j++)assert(u64(t+j*8)==(uintptr_t)(base+rva[j]));
  assert(view.objects()==0&&view.materials()==0&&!view.unstable()&&view.pairs()==0);
  auto pair=view.pair(0);assert(pair.a==-1&&pair.b==-1);
  view.dynamic(false);assert(!base[0x14f0a0]);view.dynamic(true);assert(base[0x14f0a0]);
  view.methods().setTemperatureK(view.object,300.f);assert(flt(obj+0x1c0)==300.f);
  Point vec{3,-2,1};view.methods().setVector(view.object,&vec);assert(!memcmp(obj+0x1b0,&vec,sizeof(vec)));
  assert(view.methods().objectLabel(view.object,nullptr)==nullptr);
  if(!i)ray_test(view);
  view.methods().eraseAll(view.object);
 }
 puts("PASS: 8 real factory/destructor cycles, all 40 method locations and selected virtual calls");
}
