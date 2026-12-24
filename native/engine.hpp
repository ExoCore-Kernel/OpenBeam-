#pragma once
/* ABI view of the supplied July 2026 Win64 DLL. All 40 entries are from the
 * original object. Untyped entries are opaque, they are never called here.
 * Use only one owner at a time, and never delete the object with C++ delete. */
#if defined(_WIN64)
#include "beamengine.h"
#define DC_MS
#else
#define DC_MS __attribute__((ms_abi))
struct BeamEngine;
#endif
namespace native_beam {
constexpr char revision[]="62b455f473d94ad0f23777c2ec62675c1cc31561";
inline bool matches(const char *s){
  if(!s)return false;
  for(unsigned i=0;i<sizeof(revision);i++)if(s[i]!=revision[i])return false;
  return true;
}
struct Point {float x,y,z;};
using Factory=BeamEngine*(DC_MS *)();
using Release=void(DC_MS *)(BeamEngine*);
using Revision=const char*(DC_MS *)();
using Entry=void(DC_MS *)();
using Getter=int(DC_MS *)(BeamEngine*);
using Setter=void(DC_MS *)(BeamEngine*,bool);
using Height=float(DC_MS *)(BeamEngine*,const Point*);
struct Table {
  Entry init,update,registerResource,clearMaterials,addMaterial,queryMaterial;  // 0..5
  Getter materialCount;
  Entry materialId,materialById;
  void(DC_MS *setTemperatureK)(BeamEngine*,float);
  Getter objectCount;
  Setter dynamicCollision;
  bool(DC_MS *unstable)(BeamEngine*);
  Entry spawn,spawn2,erase;
  void(DC_MS *eraseAll)(BeamEngine*);
  Entry services[4];                                                       // 17..20
  Entry meshBegin,meshFinish,meshSubmit,meshReset,meshInfo;
  Entry terrainLoad,terrainDrop,terrainOffset,terrainQuery;
  Height surfaceBelow,terrainBelow;
  double(DC_MS *castRay)(BeamEngine*,const Point*,const Point*,double,bool);
  void(DC_MS *setVector)(BeamEngine*,const Point*);
  Getter pairCount;
  void(DC_MS *pairAt)(BeamEngine*,int,int*,int*,int*,int*);
  const char*(DC_MS *objectLabel)(BeamEngine*,const void*);
  void(DC_MS *threadLimit)(BeamEngine*,int);
  Entry reserved38,destructor;
};
static_assert(sizeof(void*)==8&&sizeof(Table)==320,"Win64 only");
struct Pair {int a,b,c,d;};
struct View {
  BeamEngine *object;
  const Table& methods()const{return **reinterpret_cast<const Table* const*>(object);}
  int objects()const{return methods().objectCount(object);}
  bool unstable()const{return methods().unstable(object);}
  int materials()const{return methods().materialCount(object);}
  void dynamic(bool enabled)const{methods().dynamicCollision(object,enabled);}
  float terrainHeight(Point p)const{return methods().terrainBelow(object,&p);}
  float surfaceHeight(Point p)const{return methods().surfaceBelow(object,&p);}
  int pairs()const{return methods().pairCount(object);}
  Pair pair(int i)const{
    Pair p{-1,-1,-1,-1};methods().pairAt(object,i,&p.a,&p.b,&p.c,&p.d);return p;
  }
  // Requires a host-initialised engine, unit direction and a loaded scene.
  double ray(Point from,Point direction,double distance,bool backfaces)const{
    return methods().castRay(object,&from,&direction,distance,backfaces);
  }
};
class Owner {
  BeamEngine *ptr;
  Release release;
public:
  Owner(Factory create,Release destroy,Revision rev):
    ptr(create&&destroy&&rev&&matches(rev())?create():nullptr),release(destroy){}
#if defined(_WIN64)
  Owner():Owner(getBeamEngine,destroyBeamEngine,getBeamEngineRevision){}
#endif
  Owner(const Owner&)=delete;
  Owner& operator=(const Owner&)=delete;
  ~Owner(){if(ptr)release(ptr);}
  explicit operator bool()const{return ptr!=nullptr;}
  View view()const{return {ptr};}
};
}
#undef DC_MS
