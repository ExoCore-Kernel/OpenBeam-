#include <assert.h>
#include <math.h>
#include <stdio.h>
#include "../drive_core.h"

int main(void) {
    DriveSystem s;
    DriveNode n[3];
    DriveBeam b[2];
    int order[2];
    DriveVec zero={0,0,0}, unit={1,0,0};
    DriveReading reading;
    assert(drive_init(&s,n,3,b,order,2,0,-9.8f)==-1);
    assert(drive_init(&s,n,3,b,order,2,2000,-9.8f)==0);
    assert(drive_step(&s)==-1);
    assert(drive_node(&s,0,unit,zero,0)==-1);
    assert(drive_node(&s,1,unit,zero,-1)==-1);
    assert(drive_node(&s,3,unit,zero,1)==-1);
    assert(drive_prepare(&s)==-1);
    assert(drive_mass(&s,-1)==10);
    assert(drive_read(&s,-1,&reading)==-1);
    for(int i=0;i<3;++i) assert(!drive_node(&s,i,(DriveVec){(float)i,0,0},zero,5));
    DriveSpec d=drive_defaults(0,3);
    assert(drive_beam(&s,0,&d)==-1);
    d.b=1; d.spring=1000; d.yield_force=10; d.strength=150;
    assert(!drive_beam(&s,0,&d));
    assert(drive_prepare(&s)==-1);
    d.a=1; d.b=2;
    assert(!drive_beam(&s,1,&d));
    assert(!drive_prepare(&s));
    assert(drive_prepare(&s)==-1);
    n[1].p.x=1.04f;
    drive_forces(&s);
    assert(b[0].rest>1 && b[1].rest<1 && s.energy>0);
    assert(fabsf(n[0].f.x+n[1].f.x+n[2].f.x)<.0001f);
    n[2].p.x=3;
    drive_forces(&s);
    assert(b[1].broken && s.broken==1);
    drive_forces(&s);
    assert(s.broken==1);
    assert(!drive_read(&s,1,&reading) && reading.force==0 && reading.stress==0);
    assert(drive_init(&s,n,1,NULL,NULL,0,2000,-9.80665f)==0);
    assert(!drive_node(&s,0,zero,zero,2));
    assert(!drive_prepare(&s));
    for(int i=0;i<200;++i) assert(!drive_step(&s));
    assert(fabsf(n[0].v.z+.980665f)<.0001f);
    assert(drive_init(&s,n,3,b,order,1,2000,0)==0);
    for(int i=0;i<3;++i) assert(!drive_node(&s,i,(DriveVec){(float)i,0,0},zero,5));
    d=drive_defaults(0,1); d.type=DRIVE_LBEAM; d.pivot=2;
    assert(!drive_beam(&s,0,&d));
    assert(drive_prepare(&s)==-2);
    puts("PASS  standalone input validation, gravity, yielding, force balance and fracture");
}
