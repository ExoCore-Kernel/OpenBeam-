/*
 * Drive physics, C11. Target reference revision 62b455f473d94ad0f23777c2ec62675c1cc31561.
 * Standalone structural solver with a C interface.
 * Build with strict floating point and -ffp-contract=off. No external vehicle required.
 * Define DRIVE_WITH_VEHICLE for the optional legacy demo using vehicle_data.h.
 * To use this as a header in a separate translation unit, define DRIVE_DECLARATIONS_ONLY.
 */
#ifndef DRIVE_CORE_H
#define DRIVE_CORE_H
#if defined(_WIN32) && defined(DRIVE_EXPORTS)
# define DRIVE_API __declspec(dllexport)
#elif defined(__GNUC__)
# define DRIVE_API __attribute__((visibility("default")))
#else
# define DRIVE_API
#endif
#ifdef __cplusplus
extern "C" {
#endif

#define DRIVE_DEFAULT_HZ 2000
#define DRIVE_MAX_FLOAT 3.402823466e38f
enum DriveType { DRIVE_NORMAL, DRIVE_SUPPORT, DRIVE_BOUNDED, DRIVE_PRESSURE, DRIVE_LBEAM, DRIVE_BROKEN };
enum DriveGroup { DRIVE_PLAIN, DRIVE_FILTERED, DRIVE_ASYMMETRIC, DRIVE_LIMITED,
                  DRIVE_GAS, DRIVE_ANGLE, DRIVE_ANGLE_ASYMMETRIC, DRIVE_GROUPS };
typedef struct { float x, y, z; } DriveVec;
typedef struct {
    DriveVec p, v, f;
    float mass, dt_over_mass, gravity_force;
    int degree;                          /* scratch during preparation */
} DriveNode;

/* Inputs to the beam setters. Use drive_defaults before overriding fields.
 * Lengths in m, force in N, damping in N s/m. Signed bounds are passed to
 * the setters as ratios if positive and absolute distances if negative. */
typedef struct {
    int a, b, type;
    float spring, damping, cutoff_hz;
    float strength, yield_force, compression_limit, extension_limit, yield_cap, precompression;
    float tension_spring, tension_damping, transition_ratio, long_bound;
    float short_bound, limit_spring, transition_metres;
    float speed[2], rebound, high[2], limit_damping[2]; /* [compression, rebound] */
    float pressure, surface, volume_factor, burst_pressure, pressure_ceiling;
    int pivot;
} DriveSpec;

typedef struct {
    float max_extension, transition_ratio, transition;
    float tension_spring, tension_damping, spring_slope, damping_slope;
} DriveSupport;
typedef struct {
    float lower, upper, limit_spring, inverse_transition;
    float speed[2], damping[2], high[2], limit_damping[2];
} DriveBounded;
typedef struct {
    float area, gas, volume_offset, ambient, ceiling, burst;
} DrivePressure;
typedef struct {
    int pivot, side[2];
    float twice_cosine, tension_spring, tension_damping;
} DriveAngle;
typedef struct {
    int a, b, type, group, broken;
    float reference, rest, previous, spring, damping, filter, gain;
    float compression_yield, tension_yield, strength, min_rest, max_rest, yield_cap;
    float trigger, deformation, shortest_rest, last_force;
    float factor, deformation_threshold, residue_reference;
    union { DriveSupport support; DriveBounded bounded; DrivePressure pressure; DriveAngle angle; } u;
} DriveBeam;
/* Effective torsion state in radians, metres and seconds. The two
 * coefficients refer to negative and non-negative deflection. */
typedef struct {
    int a,b,c,d;
    float angle,target,strength,yield_torque,spring[2],damping[2],deformation;
    int broken;
} DriveTorsion;
typedef struct {
    DriveNode *node;
    DriveBeam *beam;                     /* stays indexed by caller ID */
    int *order;                          /* worker slot -> caller ID */
    int nn, nb, first_dynamic, group_end[DRIVE_GROUPS];
    float dt, hz, gravity, energy;
    float speed_bound, smoothed_speed_bound;
    unsigned steps, broken;
    int prepared;
    DriveTorsion *bars;
    int bar_count;
    const unsigned char *detached;
} DriveSystem;

typedef struct {
    double length64;
    float length, rest, reference, current_reference_ratio, rest_reference_ratio, current_rest_ratio;
    float debug_deformation, deformation, residue, force, stress, velocity;
    float spring_stress, damping_stress;
} DriveReading;
DRIVE_API int drive_read(const DriveSystem *, int, DriveReading *);
DRIVE_API float drive_mass(const DriveSystem *, int);

/* All arrays are caller-owned and must remain live. No heap allocations.
 * Configure nodes, then beams, then prepare. Reinitialise to change topology. */
DRIVE_API int drive_init(DriveSystem *, DriveNode *, int, DriveBeam *, int *, int, int, float);
DRIVE_API int drive_node(DriveSystem *, int, DriveVec, DriveVec, float);
DRIVE_API DriveSpec drive_defaults(int, int);
DRIVE_API int drive_beam(DriveSystem *, int, const DriveSpec *);
DRIVE_API int drive_torsions(DriveSystem *, DriveTorsion *, int);
DRIVE_API int drive_prepare(DriveSystem *);
DRIVE_API void drive_forces(DriveSystem *);
DRIVE_API void drive_integrate(DriveSystem *);
DRIVE_API int drive_step(DriveSystem *);
DRIVE_API float drive_gain(float, float);
DRIVE_API float drive_bounded(float, float, float, float, float *, float, float, float,
                              float, float, const float *, const float *, const float *,
                              const float *, float, float *);
DRIVE_API float drive_support(float, float, float, float, float, float, float, float, float, float);
#ifdef DRIVE_WITH_VEHICLE
DRIVE_API void reset(void);
DRIVE_API void controls(float, float, float);
DRIVE_API int advance(int);
DRIVE_API float *snapshot(void);
DRIVE_API float *telemetry(void);
DRIVE_API void test_drop(float);
DRIVE_API void launch(float);
DRIVE_API int physics_hz(void);
DRIVE_API DriveSpec drive_vehicle_spec(int);
#endif
#ifdef __cplusplus
}
#endif
#endif /* DRIVE_CORE_H */

#ifndef DRIVE_DECLARATIONS_ONLY
#if defined(__clang__)
#pragma clang fp contract(off)
#elif defined(__GNUC__)
#pragma GCC optimize ("fp-contract=off")
#endif
#if defined(_MSC_VER) && !defined(__clang__)
#include <math.h>
#include <float.h>
#define __builtin_sqrt sqrt
#define __builtin_sqrtf sqrtf
#define __builtin_inff() INFINITY
#define __builtin_fabsf fabsf
#define __builtin_copysignf copysignf
#define __builtin_isfinite _finite
#endif
#define TINY 1.0e-25f
#define LENGTH_EPS 1.0e-10f
static float mn(float a, float b) { return a < b ? a : b; }
static float mx(float a, float b) { return a > b ? a : b; }
static float ab(float a) { return __builtin_fabsf(a); }
static float sq(float a) { return __builtin_sqrtf(a); }
static int valid_vec(DriveVec x) {
    return __builtin_isfinite(x.x) && __builtin_isfinite(x.y) && __builtin_isfinite(x.z);
}
static DriveVec sub(DriveVec a, DriveVec b) {
    return (DriveVec){a.x-b.x, a.y-b.y, a.z-b.z};
}
static float dot(DriveVec a, DriveVec b) {
    return a.z*b.z + (a.y*b.y + a.x*b.x);
}
static float length(DriveVec v) { return sq(dot(v,v)); }

/* The engine stores the step as float(1.0 / integer_frequency). */
int drive_init(DriveSystem *s, DriveNode *n, int nn, DriveBeam *b, int *order, int nb,
               int hz, float gravity) {
    if (!s || !n || nn < 1 || nn > 4000 || nb < 0 || nb > 65534 ||
        (nb && (!b || !order)) || hz < 1 || !__builtin_isfinite(gravity)) return -1;
    *s=(DriveSystem){0};
    s->node=n; s->beam=b; s->order=order; s->nn=nn; s->nb=nb;
    s->hz=(float)hz; s->dt=(float)(1.0/(double)hz); s->gravity=gravity;
    for (int i=0; i<nn; ++i) n[i].mass=0;
    for (int i=0; i<nb; ++i) b[i].type=-1;
    return 0;
}

int drive_node(DriveSystem *s, int id, DriveVec p, DriveVec v, float mass) {
    if (!s || s->prepared || (unsigned)id >= (unsigned)s->nn ||
        !valid_vec(p) || !valid_vec(v) || !(mass>0) || !__builtin_isfinite(mass)) return -1;
    DriveNode *n=s->node+id;
    *n=(DriveNode){p,v,{0,0,0},mass,s->dt/mass,mass*s->gravity,0};
    n->f.z=n->gravity_force;
    return 0;
}

DriveSpec drive_defaults(int a, int b) {
    DriveSpec d={0};
    d.a=a; d.b=b; d.type=DRIVE_NORMAL; d.precompression=1;
    d.strength=d.yield_force=d.yield_cap=DRIVE_MAX_FLOAT;
    d.extension_limit=d.compression_limit=10;
    d.long_bound=d.short_bound=1; d.transition_ratio=.01f; d.transition_metres=.01f;
    d.speed[0]=d.speed[1]=-1;
    d.volume_factor=1; d.pressure=d.burst_pressure=d.pressure_ceiling=101325;
    d.pivot=-1;
    return d;
}

/* RVA 5c490. The product order affects rounding. A disabled cutoff selects
 * the unfiltered group. The result also determines how beams are sorted. */
float drive_gain(float cutoff_hz, float dt) {
    if (cutoff_hz<=0) return 1;
    float x=(dt*6.28318548f)*cutoff_hz;
    return mn(x/(x+1),1);
}
static void support_slopes(DriveBeam *b) {
    DriveSupport *u=&b->u.support;
    u->transition=u->transition_ratio*b->rest;
    float inv=1/(u->transition+TINY);
    u->spring_slope=(u->tension_spring-b->spring)*inv;
    u->damping_slope=(u->tension_damping-b->damping)*inv;
}

/* Normal 71680, asymmetric 71d40, bounded 71f90, pressure 723c0, L 72270.
 * Store the raw spring separately from the support transition length. */
int drive_beam(DriveSystem *s, int id, const DriveSpec *d) {
    if (!s || !d || s->prepared || (unsigned)id >= (unsigned)s->nb ||
        (unsigned)d->a >= (unsigned)s->nn || (unsigned)d->b >= (unsigned)s->nn ||
        (unsigned)d->type >= DRIVE_BROKEN || !(s->node[d->a].mass>0) ||
        !(s->node[d->b].mass>0) || !(d->precompression>=0) ||
        (d->type==DRIVE_LBEAM && ((unsigned)d->pivot >= (unsigned)s->nn ||
           d->pivot==d->a || d->pivot==d->b))) return -1;
    DriveBeam *b=s->beam+id;
    *b=(DriveBeam){0};
    b->a=d->a; b->b=d->b; b->type=d->type;
    const DriveNode *a=s->node+d->a, *c=s->node+d->b;
    float cap=mn(a->mass,c->mass)*s->hz;
    b->spring=d->spring;
    float raw_d=d->damping;
    b->strength=d->strength;
    float yield=d->yield_force;
    if (d->a==d->b) {
        b->spring=raw_d=0; yield=b->strength=1.0e20f;
    }
    b->damping=mn(raw_d,cap)*s->hz;
    b->previous=length(sub(a->p,c->p));
    b->shortest_rest=b->reference=b->rest=b->previous*d->precompression;
    b->factor=d->precompression;
    b->deformation_threshold=DRIVE_MAX_FLOAT;
    b->residue_reference=b->reference;
    b->gain=drive_gain(d->cutoff_hz,s->dt);
    b->compression_yield=b->trigger=mn(ab(yield),b->strength);
    b->tension_yield=-b->compression_yield;
    b->min_rest=mx(b->rest/mx(d->compression_limit,1),.02f);
    b->max_rest=mx(d->extension_limit,1)*b->rest;
    b->yield_cap=d->yield_cap;
    switch (b->type) {
    case DRIVE_NORMAL:
        b->group=b->gain<.758547008f ? DRIVE_FILTERED : DRIVE_PLAIN;
        break;
    case DRIVE_SUPPORT: {
        DriveSupport *u=&b->u.support;
        b->group=DRIVE_ASYMMETRIC;
        u->max_extension=d->long_bound>=0 ? b->reference*d->long_bound : -d->long_bound;
        u->transition_ratio=d->transition_ratio;
        u->tension_spring=d->tension_spring;
        u->tension_damping=mn(d->tension_damping,cap)*s->hz;
        support_slopes(b);
        break;
    }
    case DRIVE_BOUNDED: {
        DriveBounded *u=&b->u.bounded;
        b->group=DRIVE_LIMITED;
        float denom=b->rest+TINY;
        u->upper=d->long_bound>0 ? d->long_bound : -(d->long_bound/denom);
        u->lower=-(d->short_bound>0 ? d->short_bound : mn(1,-(d->short_bound/denom)));
        u->limit_spring=d->limit_spring;
        u->inverse_transition=1/(mx(d->transition_metres,0)+TINY);
        u->damping[0]=raw_d; u->damping[1]=d->rebound;
        for (int j=0;j<2;++j) {
            u->speed[j]=d->speed[j]<0 ? __builtin_inff() : d->speed[j];
            u->high[j]=d->high[j]; u->limit_damping[j]=d->limit_damping[j];
        }
        break;
    }
    case DRIVE_PRESSURE: {
        DrivePressure *u=&b->u.pressure;
        b->group=DRIVE_GAS;
        b->compression_yield=DRIVE_MAX_FLOAT;
        u->area=d->volume_factor;
        u->gas=(d->pressure*b->reference)*d->surface;
        u->volume_offset=(1-d->volume_factor)*b->reference;
        u->ambient=d->surface*101325;
        u->ceiling=mx(d->surface*d->pressure_ceiling,u->ambient);
        u->burst=mx(d->surface*d->burst_pressure-u->ambient,0);
        /* At construction the DLL uses the signed tension field here. */
        b->trigger=mn(mn(b->strength,b->tension_yield),u->burst);
        break;
    }
    case DRIVE_LBEAM: {
        DriveAngle *u=&b->u.angle;
        b->group=(d->tension_spring!=b->spring || d->tension_damping!=raw_d)
                    ? DRIVE_ANGLE_ASYMMETRIC : DRIVE_ANGLE;
        b->compression_yield=DRIVE_MAX_FLOAT; b->tension_yield=-DRIVE_MAX_FLOAT;
        b->trigger=b->strength; b->damping=raw_d;
        u->tension_spring=d->tension_spring; u->tension_damping=d->tension_damping;
        u->pivot=d->pivot;
        break;
    }
    }
    return 0;
}

/* Reproduce the directed group construction at 6ec50 / 6fba0. Repeatedly
 * choose a beam with minimum degree at the sparse end, then highest degree
 * at the other end. An equal degree makes the second endpoint the source.
 * Sorting on (source, target, original id) makes accumulation deterministic. */
static int before(const DriveSystem *s, int i, int j) {
    const DriveBeam *x=s->beam+i, *y=s->beam+j;
    if (x->a!=y->a) return x->a<y->a;
    return x->b!=y->b ? x->b<y->b : i<j;
}
static int side_beam(const DriveSystem *s, int a, int pivot) {
    for (int k=s->nb-1;k>=0;--k) {
        int id=s->order[k]; const DriveBeam *b=s->beam+id;
        if ((b->a==a && b->b==pivot) || (b->b==a && b->a==pivot)) return id;
    }
    return -1;
}
int drive_prepare(DriveSystem *s) {
    if (!s || s->prepared || (unsigned)s->first_dynamic>(unsigned)s->nn) return -1;
    for (int i=0;i<s->nn;++i) if (!(s->node[i].mass>0)) return -1;
    for (int i=0;i<s->nb;++i) if ((unsigned)s->beam[i].type>=DRIVE_BROKEN) return -1;
    int end=0;
    for (int g=0;g<DRIVE_GROUPS;++g) {
        int start=end;
        for (int i=0;i<s->nn;++i) s->node[i].degree=0;
        for (int i=0;i<s->nb;++i) {
            DriveBeam *q=s->beam+i;
            if (q->group!=g) continue;
            s->order[end++]=i;
            ++s->node[q->a].degree; ++s->node[q->b].degree;
        }
        for (;;) {
            int low=2147483647, high=0, src=-1;
            for (int j=start;j<end;++j) {
                DriveBeam *q=s->beam+s->order[j];
                int a=q->a, b=q->b;
                if (s->node[b].degree>=s->node[a].degree) { int t=a; a=b; b=t; }
                int da=s->node[a].degree, db=s->node[b].degree;
                if (db>0 && (db<low || (db==low && da>high))) {
                    src=a; low=db; high=da;
                }
            }
            if (src<0) break;
            s->node[src].degree=-1;
            for (int j=start;j<end;++j) {
                DriveBeam *q=s->beam+s->order[j];
                if (q->a!=src && q->b!=src) continue;
                if (s->node[q->a].degree<0 && q->a!=src) continue;
                if (s->node[q->b].degree<0 && q->b!=src) continue;
                if (q->b==src) { q->b=q->a; q->a=src; }
                --s->node[q->b].degree;
            }
        }
        /* Insertion sort is used only at setup, never during a step. */
        for (int j=start+1;j<end;++j) {
            int id=s->order[j], k=j;
            while (k>start && before(s,id,s->order[k-1])) {
                s->order[k]=s->order[k-1]; --k;
            }
            s->order[k]=id;
        }
        s->group_end[g]=end;
    }
    for (int k=s->group_end[DRIVE_GAS];k<end;++k) {
        DriveBeam *b=s->beam+s->order[k];
        DriveAngle *u=&b->u.angle;
        u->side[0]=side_beam(s,b->a,u->pivot);
        u->side[1]=side_beam(s,b->b,u->pivot);
        DriveVec z=s->node[u->pivot].p;
        DriveVec x=sub(s->node[b->a].p,z), y=sub(s->node[b->b].p,z);
        float xx=dot(x,x), yy=dot(y,y);
        u->twice_cosine=((yy+xx)-b->reference*b->reference)/mx(TINY,sq(yy*xx));
        if (u->side[0]<0 || u->side[1]<0 || ab(u->twice_cosine)>2) return -2;
    }
    s->prepared=1;
    return 0;
}

static float history(float delta, float *state, float gain) {
    float next=(delta-*state)*gain+*state;
    *state=next;
    return __builtin_copysignf(mn(ab(next),ab(delta)),delta);
}

/* The two scalar routines retain their original drive.c signatures. */
float drive_bounded(float rest, float previous, float l, float spring, float *filter,
                    float gain, float lower, float upper, float limit_spring,
                    float transition, const float *speed, const float *damping,
                    const float *high, const float *limit_damping, float hz, float *effk) {
    float delta=(previous-l)*hz;
    float filtered=history(delta,filter,gain);
    float mag=ab(filtered);
    int side=delta<0;
    float d=damping[side], e=l-rest;
    if (mag>speed[side])
        d=((mag-speed[side])*high[side]+speed[side]*d)/mag;
    float hi=rest*upper, lo=rest*lower;
    if (e>hi || e<lo) {
        float w=mn(1,(e>hi ? e-hi : lo-e)*transition);
        d=d+(limit_damping[side]-d)*w;
        spring=spring+(limit_spring-spring)*w;
    }
    *effk=spring;
    return filtered*d-spring*e;
}
float drive_support(float rest, float previous, float l, float cd, float transition,
                    float td, float tk, float kslope, float dslope, float ck) {
    float e=l-rest, delta=previous-l;
    if (e>0) {
        if (e<transition) return (e*dslope+cd)*delta-(e*kslope+ck)*e;
        return delta*td-tk*e;
    }
    return delta*cd-ck*e;
}

/* Four-node torsion bars, 28b21. A and B are the two outer points.
 * C and D span the rotation axis. The two packed dot products in this
 * loop use different addition orders, including for normalisation. */
static DriveVec add(DriveVec a,DriveVec b) {
    return (DriveVec){a.x+b.x,a.y+b.y,a.z+b.z};
}
static DriveVec mul(DriveVec a,float k) {
    return (DriveVec){a.x*k,a.y*k,a.z*k};
}
static DriveVec divide(DriveVec a,float k) {
    return (DriveVec){a.x/k,a.y/k,a.z/k};
}
static DriveVec cross(DriveVec a,DriveVec b) {
    return (DriveVec){a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};
}
static float dot_left(DriveVec a,DriveVec b) {
    return (a.z*b.z+a.x*b.x)+a.y*b.y;
}
static float dot_right(DriveVec a,DriveVec b) {
    return (a.z*b.z+a.y*b.y)+a.x*b.x;
}
static void break_bar(DriveTorsion *t) {
    t->broken=1;
    t->spring[0]=t->spring[1]=t->damping[0]=t->damping[1]=0;
    t->strength=t->yield_torque=1;
}
int drive_torsions(DriveSystem *s,DriveTorsion *bars,int count) {
    if (!s || count<0 || (count && !bars)) return -1;
    for (int i=0;i<count;++i) {
        DriveTorsion *t=bars+i;
        if ((unsigned)t->a>=(unsigned)s->nn || (unsigned)t->b>=(unsigned)s->nn ||
            (unsigned)t->c>=(unsigned)s->nn || (unsigned)t->d>=(unsigned)s->nn) return -1;
    }
    s->bars=bars; s->bar_count=count;
    return 0;
}
static void torsion_forces(DriveSystem *s,DriveTorsion *t) {
    DriveNode *a=s->node+t->a,*b=s->node+t->b,*c=s->node+t->c,*d=s->node+t->d;
    DriveVec u=sub(a->p,c->p),v=sub(b->p,c->p),w=sub(d->p,c->p);
    float norm=dot(w,w), len=sq(norm);
    DriveVec proj=divide(w,norm+TINY),axis_v=sub(d->v,c->v);
    DriveVec x=cross(w,u),y=cross(w,v);
    x=divide(x,dot_left(x,x)+TINY);
    y=divide(y,dot_right(y,y)+TINY);
    DriveVec ua=sub(a->v,add(mul(axis_v,dot(u,proj)),c->v));
    DriveVec vb=sub(b->v,add(mul(axis_v,dot(v,proj)),c->v));
    float rate=(dot(ua,x)-dot(vb,y))*len;
    float angle=t->angle-rate*s->dt;
    float e=angle-t->target;
    int side=e>=0;
    float torque=e*t->spring[side];
    if (ab(torque)>mn(t->strength,t->yield_torque)) {
        if (ab(torque)>t->strength) {
            break_bar(t);
            torque=0;
        } else if (ab(torque)>t->yield_torque) {
            torque=__builtin_copysignf(t->yield_torque,torque);
            float q=t->yield_torque/(t->spring[side]+TINY);
            float clipped=__builtin_copysignf(q,angle)+t->target;
            t->deformation=(angle-clipped)+t->deformation;
            angle=clipped;
        }
    }
    t->angle=angle;
    DriveVec moment=mul(w,(torque-rate*t->damping[side])/(len+LENGTH_EPS));
    float common=dot(moment,w);
    float ax=.5f*dot_left(moment,x), by=.5f*dot_right(moment,y);
    a->f=add(sub(mul(x,common),mul(w,ax)),a->f);
    b->f=sub(b->f,sub(mul(y,common),mul(w,by)));
    DriveVec du=sub(w,u),dv=sub(w,v);
    DriveVec left=sub(mul(y,dot_left(dv,moment)),mul(dv,by));
    DriveVec right=sub(mul(x,dot_right(du,moment)),mul(du,ax));
    c->f=add(sub(left,right),c->f);
    left=sub(mul(y,dot_left(v,moment)),mul(v,by));
    right=sub(mul(x,dot_right(u,moment)),mul(u,ax));
    d->f=add(sub(left,right),d->f);
}
static int connects(const DriveBeam *b,int i,int j) {
    return (b->a==i && b->b==j) || (b->a==j && b->b==i);
}

/* The native fracture path invalidates linked L beams. Auxiliary effects
 * tied to Lua, triangle meshes, rails and hydros are outside this solver. */
static void fracture(DriveSystem *s, DriveBeam *b) {
    if (b->broken) return;
    b->broken=1; b->last_force=0; ++s->broken;
    if (b->type==DRIVE_NORMAL || b->type==DRIVE_SUPPORT) {
        b->damping=b->spring=0; b->trigger=1.0e30f;
        if (b->type==DRIVE_SUPPORT) {
            b->u.support.tension_spring=b->u.support.tension_damping=0;
            b->u.support.transition=0;
            b->compression_yield=1.0e30f; b->tension_yield=-1.0e30f;
        }
    } else if (b->type==DRIVE_LBEAM) {
        b->spring=b->damping=0;
        b->u.angle.tension_spring=b->u.angle.tension_damping=0;
        b->trigger=1.0e30f;
        return;
    }
    for (int i=0;i<s->bar_count;++i) {
        DriveTorsion *t=s->bars+i;
        if (connects(b,t->a,t->c) || connects(b,t->c,t->d) || connects(b,t->d,t->b))
            break_bar(t);
    }
    for (int k=s->group_end[DRIVE_GAS]; k<s->nb; ++k) {
        DriveBeam *a=s->beam+s->order[k];
        int p=a->u.angle.pivot;
        if ((b->a==p && (b->b==a->a || b->b==a->b)) ||
            (b->b==p && (b->a==a->a || b->a==a->b))) fracture(s,a);
    }
}

/* 1b030, 81880 and 7fb80. Extension and force have opposite signs.
 * The shortened or lengthened rest length is retained even on fracture. */
static float overload(DriveSystem *s, DriveBeam *b, float force, float k, float l, float e) {
    if (b->broken) return 0;
    float old=b->rest;
    int yielded=0;
    if (e<0) {
        if (force>b->compression_yield && old>b->min_rest && k>0) {
            b->rest=mx(mn(0,b->compression_yield/k+e)+old,b->min_rest);
            force=mx(0,(b->compression_yield+force)*.5f);
            float ratio=mx(1,old/mx(TINY,b->rest));
            b->compression_yield=mn(ratio*b->compression_yield,b->yield_cap);
            yielded=1;
        }
    } else if (force<b->tension_yield && b->max_rest>old && k>0) {
        b->rest=mn(mx(0,b->tension_yield/k+e)+old,b->max_rest);
        force=mn(0,(b->tension_yield+force)*.5f);
        float ratio=mx(1,b->rest/mx(TINY,old));
        b->tension_yield=mx(ratio*b->tension_yield,-b->yield_cap);
        b->strength-=(b->rest-old)*k;
        yielded=1;
    }
    if (yielded) {
        float change=b->rest-old;
        b->trigger=mn(mn(b->compression_yield,-b->tension_yield),b->strength);
        if (e>=0 && b->type==DRIVE_PRESSURE) b->trigger=mn(b->trigger,b->u.pressure.burst);
        b->deformation=change+b->deformation;
        if (b->type==DRIVE_NORMAL || b->type==DRIVE_SUPPORT) {
            s->energy=mx(((k*.5f)*change)*change,0)+s->energy;
            b->shortest_rest=mn(b->shortest_rest,b->rest);
        } else if (b->type==DRIVE_PRESSURE) {
            s->energy=mx((change*change)*(k*.5f),0)+s->energy;
        }
        if (b->type==DRIVE_SUPPORT) support_slopes(b);
    }
    float limit=(b->type==DRIVE_PRESSURE && l<b->reference) ? b->u.pressure.burst : b->strength;
    if (ab(force)>limit) {
        if (b->type!=DRIVE_BOUNDED && b->type!=DRIVE_LBEAM) {
            float residual=b->rest-l;
            s->energy=mx((residual*residual)*(.5f*mx(0,k)),0)+s->energy;
        }
        fracture(s,b);
        return 0;
    }
    return force;
}

/* Float and double lengths have different reduction precisions. The force
 * query projects the difference in the endpoint accumulators. It is distinct
 * from the scalar last_force in the worker. Only this query uses RSQRTSS. */
static float inverse_root(float x) {
#if defined(__SSE__) && (defined(__GNUC__) || defined(__clang__))
    typedef float vec4 __attribute__((vector_size(16)));
    vec4 a={x,0,0,0};
    return __builtin_ia32_rsqrtss(a)[0];
#else
    return 1/sq(x);
#endif
}
float drive_mass(const DriveSystem *s,int i) {
    return (s && (unsigned)i<(unsigned)s->nn) ? s->node[i].mass : 10;
}
int drive_read(const DriveSystem *s,int id,DriveReading *out) {
    if (!out) return -1;
    *out=(DriveReading){0};
    if (!s || !s->prepared || (unsigned)id>=(unsigned)s->nb) return -1;
    const DriveBeam *b=&s->beam[id];
    const DriveNode *a=s->node+b->a,*c=s->node+b->b;
    DriveVec d=sub(a->p,c->p);
    float l=length(d),r=b->rest,ref=b->reference,base_length=b->factor*ref;
    out->length=l;
    out->length64=__builtin_sqrt((double)(d.z*d.z)+((double)(d.x*d.x)+(double)(d.y*d.y)));
    out->reference=ref; out->rest=r;
    out->current_reference_ratio=l/ref;
    out->rest_reference_ratio=r/(base_length+TINY);
    out->current_rest_ratio=r==0?l:l/r;
    out->debug_deformation=(base_length+TINY+b->deformation)/(base_length+TINY);
    if (b->broken) return 0;
    float deform=ab(r-base_length)/(base_length+TINY);
    out->deformation=deform>b->deformation_threshold ? deform : 0;
    out->residue=ab(r-b->residue_reference)/(b->residue_reference+TINY);
    out->velocity=dot(sub(a->v,c->v),d)/(l+TINY);
    DriveVec diff=sub(c->p,a->p);
    float z2=diff.z*diff.z, xy=diff.y*diff.y+diff.x*diff.x;
    out->force=inverse_root((z2+TINY)+xy)*dot(sub(a->f,c->f),diff);
    float speed=dot(sub(c->v,a->v),d)/(l+LENGTH_EPS);
    float e=l-r, k=b->spring, damp=b->damping;
    switch (b->type) {
    case DRIVE_NORMAL:
        out->stress=e*k;
        if (b->gain<.758547008f)
            speed=__builtin_copysignf(mn(ab(b->filter),ab(speed)),speed);
        out->damping_stress=-((s->dt*damp)*speed);
        break;
    case DRIVE_SUPPORT: {
        const DriveSupport *u=&b->u.support;
        if (e>0) {
            if (e>u->max_extension) return 0;
            k=u->tension_spring;
            out->stress=e*k;
            if (e<u->transition) {
                k=e*u->spring_slope+b->spring;
                damp=e*u->damping_slope+b->damping;
            } else damp=u->tension_damping;
        } else out->stress=e*k;
        out->damping_stress=-((s->dt*damp)*speed);
        break;
    }
    case DRIVE_BOUNDED: {
        const DriveBounded *u=&b->u.bounded;
        int side=speed<0;
        float mag=mn(ab(speed),ab(b->filter));
        float split=u->speed[side];
        damp=u->damping[side];
        if (mag>split) damp=((mag-split)*u->high[side]+split*damp)/mag;
        float upper=r*u->upper,lower=r*u->lower;
        if (e>upper || e<lower) {
            float w=mn(1,(e>upper?e-upper:lower-e)*u->inverse_transition);
            k=k+(u->limit_spring-k)*w;
            damp=damp+(u->limit_damping[side]-damp)*w;
        }
        out->stress=k*e;
        out->damping_stress=-(__builtin_copysignf(mag,speed)*damp);
        break;
    }
    case DRIVE_PRESSURE: {
        const DrivePressure *u=&b->u.pressure;
        float q=mn(u->gas/(l*u->area+u->volume_offset)-u->ambient,u->ceiling);
        if (e>=0) { q-=e*k; out->damping_stress=-(speed*damp); }
        out->stress=-q;
        break;
    }
    default:
        out->stress=e*k;
        break;
    }
    out->spring_stress=b->type==DRIVE_SUPPORT ? e*k : out->stress;
    return 0;
}

/* 27990. Do not algebraically simplify the unfiltered expression, or
 * change the order of the dot product, the projection or the additions. */
void drive_forces(DriveSystem *s) {
    if (!s || !s->prepared) return;
    for (int j=0;j<s->nb;++j) {
        DriveBeam *b=s->beam+s->order[j];
        if(s->detached&&s->detached[s->order[j]])continue;
        if (b->broken && (b->type==DRIVE_BOUNDED || b->type==DRIVE_PRESSURE)) continue;
        DriveNode *a=s->node+b->a, *c=s->node+b->b;
        int angle=b->type==DRIVE_LBEAM;
        DriveVec diff=angle ? sub(a->p,c->p) : sub(c->p,a->p);
        float l=length(diff), prev=b->previous, e=l-b->rest;
        float k=b->spring, force=0, inv=0;
        int check=1;
        b->previous=l;
        switch (b->group) {
        case DRIVE_PLAIN:
            force=(b->rest*k+b->damping*prev)-(k+b->damping)*l;
            break;
        case DRIVE_FILTERED:
            force=(b->rest-l)*k+history(prev-l,&b->filter,b->gain)*b->damping;
            break;
        case DRIVE_ASYMMETRIC: {
            const DriveSupport *u=&b->u.support;
            if (e>0 && e>u->max_extension) { fracture(s,b); continue; }
            force=drive_support(b->rest,prev,l,b->damping,u->transition,
                    u->tension_damping,u->tension_spring,u->spring_slope,u->damping_slope,k);
            /* In the interpolation band the native worker skips overload. */
            if (e>0) {
                k=u->tension_spring;
                check=e>=u->transition && force<b->tension_yield;
            } else check=force>b->compression_yield;
            break;
        }
        case DRIVE_LIMITED: {
            const DriveBounded *u=&b->u.bounded;
            force=drive_bounded(b->rest,prev,l,k,&b->filter,b->gain,u->lower,u->upper,
                   u->limit_spring,u->inverse_transition,u->speed,u->damping,u->high,
                   u->limit_damping,s->hz,&k);
            break;
        }
        case DRIVE_GAS: {
            const DrivePressure *u=&b->u.pressure;
            float volume=u->area*l+u->volume_offset;
            force=mn(u->gas/mx(volume,0),u->ceiling)-u->ambient;
            if (e>=0) force=force+((prev-l)*b->damping-e*k);
            break;
        }
        case DRIVE_ANGLE:
        case DRIVE_ANGLE_ASYMMETRIC: {
            const DriveAngle *u=&b->u.angle;
            float x=s->beam[u->side[0]].previous, y=s->beam[u->side[1]].previous;
            b->previous=prev;
            b->rest=sq((x-y*u->twice_cosine)*x+y*y);
            e=l-b->rest;
            inv=1/(l+LENGTH_EPS);
            float delta=dot(sub(c->v,a->v),diff)*inv;
            float d=b->damping;
            if (b->group==DRIVE_ANGLE_ASYMMETRIC && e>=0) {
                d=u->tension_damping; k=u->tension_spring;
            }
            force=history(delta,&b->filter,b->gain)*d-e*k;
            break;
        }
        }
        if (check && (b->type==DRIVE_SUPPORT || ab(force)>b->trigger))
            force=overload(s,b,force,k,l,e);
        b->last_force=force;
        float scale=angle ? force*inv : force/(l+LENGTH_EPS);
        DriveVec f={scale*diff.x,scale*diff.y,scale*diff.z};
        if (angle) {
            a->f.x+=f.x; a->f.y+=f.y; a->f.z+=f.z;
            c->f.x-=f.x; c->f.y-=f.y; c->f.z-=f.z;
        } else {
            c->f.x+=f.x; c->f.y+=f.y; c->f.z+=f.z;
            a->f.x-=f.x; a->f.y-=f.y; a->f.z-=f.z;
        }
    }
    for (int i=0;i<s->bar_count;++i) torsion_forces(s,s->bars+i);
}

/* Dynamic-node path, 222c0. Consume the accumulator, integrate with the
 * new velocity and initialise the next accumulator to the gravity force. */
#ifdef DRIVE_COMPENSATED
static DriveVec position_error[4000];
#endif
void drive_integrate(DriveSystem *s) {
    if (!s || !s->prepared) return;
    DriveVec peak={0,0,0};
    for (int i=s->first_dynamic;i<s->nn;++i) {
        DriveNode *n=s->node+i;
        float a=n->dt_over_mass;
        n->v.x=n->f.x*a+n->v.x; n->v.y=n->f.y*a+n->v.y; n->v.z=n->f.z*a+n->v.z;
#ifdef DRIVE_COMPENSATED
        /* Retain sub-ULP travel instead of rounding it away on long drives. */
        DriveVec delta=sub(mul(n->v,s->dt),position_error[i]);
        DriveVec next=add(n->p,delta);
        position_error[i]=sub(sub(next,n->p),delta);
        n->p=next;
#else
        n->p.x=n->v.x*s->dt+n->p.x; n->p.y=n->v.y*s->dt+n->p.y; n->p.z=n->v.z*s->dt+n->p.z;
#endif
        peak.x=mx(ab(n->v.x),peak.x); peak.y=mx(ab(n->v.y),peak.y); peak.z=mx(ab(n->v.z),peak.z);
        n->f=(DriveVec){0,0,n->gravity_force};
    }
    /* The x86 worker uses the two hardware approximations in sequence. */
#if defined(__SSE__) && (defined(__GNUC__) || defined(__clang__))
    typedef float vec4 __attribute__((vector_size(16)));
    vec4 x={dot(peak,peak),0,0,0};
    s->speed_bound=__builtin_ia32_rcpss(__builtin_ia32_rsqrtss(x))[0];
#else
    s->speed_bound=length(peak);
#endif
    float old=s->smoothed_speed_bound;
    s->smoothed_speed_bound=mx(s->speed_bound,(s->speed_bound-old)*.01f+old);
    ++s->steps;
}

int drive_step(DriveSystem *s) {
    if (!s || !s->prepared) return -1;
    drive_integrate(s);
    /* Outer step loop, 14d70. The raw worker accepts existing reactions. */
    for (int i=0;i<s->first_dynamic;++i) s->node[i].f=(DriveVec){0,0,0};
    drive_forces(s);
    for (int i=0;i<s->nn;++i) {
        DriveNode *n=s->node+i;
        if (!valid_vec(n->p) || !valid_vec(n->v) || !valid_vec(n->f)) return -2;
    }
    return 0;
}
#ifdef DRIVE_WITH_VEHICLE
/* Optional adapter for the original 399-node demonstration. These mappings
 * are explicit because its compact header omits several setBeam arguments.
 * The solver above does not assume any vehicle, tyres or collision scene. */
#include "vehicle_data.h"
#ifndef DRIVE_DEMO_HZ
#define DRIVE_DEMO_HZ 20000
#endif
#if DRIVE_DEMO_HZ < 200
#error The demo samples chassis direction at 200 Hz.
#endif
#if NN != 399 || NB != 2660
#error The demo requires the matching 399-node vehicle. Use the core API for other vehicles.
#endif
DriveSpec drive_vehicle_spec(int i) {
    if ((unsigned)i>=NB) return drive_defaults(-1,-1);
    DriveSpec d=drive_defaults(beams[i].a,beams[i].b);
    d.type=beams[i].t;
    d.spring=beams[i].k; d.damping=beams[i].d; d.cutoff_hz=beams[i].cutoff;
    d.yield_force=beams[i].y; d.strength=beams[i].s;
    d.extension_limit=beams[i].upper; d.precompression=beams[i].rest;
    d.long_bound=beams[i].longb; d.short_bound=beams[i].shortb;
    d.limit_spring=beams[i].limitk;
    d.speed[0]=d.speed[1]=beams[i].split;
    d.rebound=beams[i].slowdr;
    d.high[0]=beams[i].fastd; d.high[1]=beams[i].fastdr;
    d.limit_damping[0]=beams[i].limitd; d.limit_damping[1]=beams[i].limitdr;
    d.transition_metres=beams[i].transition;
    return d;
}

/* These scene equations are the supplied demo's tyres, ground and wall.
 * They feed the solver as external inputs. No native collision mesh, Lua
 * powertrain, friction materials or tyre pressure data are in vehicle_data.h. */
static DriveSystem world;
static DriveNode car[NN];
static DriveBeam structure[NB];
static int slots[NB], parent[NN], root;
static const int hubs[4]={379,380,364,365};
static const float hub_floor[4]={.2347f,.2347f,.31966f,.31966f};
static float pose[NN*7], stats[18], loads[4], peak_z, total_mass;
static DriveVec initial_center, center, velocity;
static float cosine, sine, throttle, steering, braking;
static int bad, contacts;
static float clamp(float x,float a,float b) { return mn(mx(x,a),b); }
static int component(int i) {
    while (parent[i]!=i) {
        parent[i]=parent[parent[i]];
        i=parent[i];
    }
    return i;
}
static void chassis(void) {
    for (int i=0;i<NN;++i) parent[i]=i;
    for (int j=0;j<NB;++j) {
        DriveBeam *q=structure+j;
        if (!q->broken) {
            int a=component(q->a), b=component(q->b);
            if (a!=b) parent[b]=a;
        }
    }
    root=component(0);
    float m=0;
    DriveVec p={0,0,0}, v={0,0,0};
    for (int i=0;i<NN;++i) if (component(i)==root) {
        float w=car[i].mass;
        m+=w;
        p.x+=w*car[i].p.x; p.y+=w*car[i].p.y; p.z+=w*car[i].p.z;
        v.x+=w*car[i].v.x; v.y+=w*car[i].v.y; v.z+=w*car[i].v.z;
    }
    if (!(m>0)) return;
    center=(DriveVec){p.x/m,p.y/m,p.z/m};
    velocity=(DriveVec){v.x/m,v.y/m,v.z/m};
    float a=0, d=0;
    for (int i=0;i<NN;++i) if (component(i)==root) {
        float rx=nodes[i][0]-initial_center.x, ry=nodes[i][1]-initial_center.y;
        float x=car[i].p.x-center.x, y=car[i].p.y-center.y;
        a+=car[i].mass*(rx*x+ry*y);
        d+=car[i].mass*(rx*y-ry*x);
    }
    float l=sq(a*a+d*d);
    if (l>.001f) { cosine=a/l; sine=d/l; }
}
int physics_hz(void) { return DRIVE_DEMO_HZ; }
void reset(void) {
    bad=contacts=0;
    initial_center=(DriveVec){0,0,0};
    total_mass=peak_z=0; cosine=1; sine=throttle=steering=braking=0;
    for (int j=0;j<4;++j) loads[j]=0;
    if (drive_init(&world,car,NN,structure,slots,NB,DRIVE_DEMO_HZ,-9.80665f)) { bad=1; return; }
    for (int i=0;i<NN;++i) {
        float m=nodes[i][3];
        DriveVec p={nodes[i][0],nodes[i][1],nodes[i][2]};
        if (drive_node(&world,i,p,(DriveVec){0,0,0},m)) { bad=1; return; }
        total_mass+=m;
        initial_center.x+=m*p.x; initial_center.y+=m*p.y;
    }
    initial_center.x/=total_mass; initial_center.y/=total_mass;
    for (int i=0;i<NB;++i) {
        DriveSpec d=drive_vehicle_spec(i);
        if (drive_beam(&world,i,&d)) { bad=1; return; }
    }
    if (drive_prepare(&world)) { bad=1; return; }
    chassis();
}
void controls(float t,float s,float h) {
    throttle=clamp(t,-1,1); steering=clamp(s,-1,1); braking=clamp(h,0,1);
}
void launch(float kmh) {
    reset();
    float speed=clamp(kmh,0,120)/3.6f;
    for (int i=0;i<NN;++i) car[i].v.x=-speed;
    chassis();
}
void test_drop(float height) {
    reset();
    for (int i=0;i<NN;++i) car[i].p.z+=clamp(height,0,10);
    chassis();
}
static void tyre_loads(void) {
    float fx=-cosine,fy=-sine,lx=sine,ly=-cosine;
    for (int j=0;j<4;++j) {
        DriveNode *n=car+hubs[j];
        float depth=hub_floor[j]-n->p.z;
        float normal=depth>0 ? mx(0,180000*depth-2800*n->v.z) : 0;
        loads[j]=normal;
        n->f.z+=normal;
        if (normal<=0) continue;
        float tx=fx, ty=fy;
        if (j<2) {
            float angle=steering*.48f, a=1-.5f*angle*angle;
            tx=fx*a-lx*angle; ty=fy*a-ly*angle;
            float mag=sq(tx*tx+ty*ty);
            tx/=mag; ty/=mag;
        }
        float wx=-ty, wy=tx, vs=n->v.x*tx+n->v.y*ty, vl=n->v.x*wx+n->v.y*wy;
        float longitudinal=-vs*30;
        if (j>=2) {
            float torque=throttle*(throttle>=0?6.5f:4)*total_mass*.5f;
            if ((vs>32 && torque>0) || (vs< -12 && torque<0)) torque=0;
            longitudinal+=torque;
        }
        longitudinal-=braking*clamp(vs*3500,-normal*1.2f,normal*1.2f);
        float lateral=-vl*4500;
        float mag=sq(longitudinal*longitudinal+lateral*lateral), limit=normal*1.05f;
        if (mag>limit && mag>0) {
            float r=limit/mag;
            longitudinal*=r; lateral*=r;
        }
        n->f.x+=longitudinal*tx+lateral*wx;
        n->f.y+=longitudinal*ty+lateral*wy;
    }
}
static int road_and_wall(DriveNode *n,float old_x) {
    int hit=0;
    if (ab(n->p.y)<=4 && n->p.z<1.57f) {
        if (old_x>=-12.667f && n->p.x< -12.667f) {
            n->p.x=-12.667f;
            if (n->v.x<0) n->v.x=0;
            hit=1;
        } else if (old_x<=-13.217f && n->p.x> -13.217f) {
            n->p.x=-13.217f;
            if (n->v.x>0) n->v.x=0;
            hit=1;
        }
    }
    if (n->p.z<-.03f) {
        n->p.z=-.03f;
        if (n->v.z<0) {
            float impulse=-n->v.z;
            n->v.z=0;
            float h=sq(n->v.x*n->v.x+n->v.y*n->v.y);
            float scale=h>0 ? mx(0,1-.65f*impulse/h) : 0;
            n->v.x*=scale; n->v.y*=scale;
        }
    }
    return hit;
}
#ifdef DRIVE_TESTING
/* Comparison hooks expose only the instants where the external scene
 * provides loads or boundary conditions to the two physics routines. */
extern void trace_inputs(const DriveSystem *);
extern void trace_integrated(const DriveSystem *);
extern void trace_boundary(const DriveSystem *);
extern void trace_forces(const DriveSystem *);
#endif
static void one(void) {
    float old_x[NN];
    for (int i=0;i<NN;++i) old_x[i]=car[i].p.x;
    /* Fixed sampling independent of the UI's snapshot frequency. */
    if (world.steps%(DRIVE_DEMO_HZ/200)==0) chassis();
    tyre_loads();
#ifdef DRIVE_TESTING
    trace_inputs(&world);
#endif
    drive_integrate(&world);
#ifdef DRIVE_TESTING
    trace_integrated(&world);
#endif
    for (int i=0;i<NN;++i) {
        DriveNode *n=car+i;
        contacts+=road_and_wall(n,old_x[i]);
        peak_z=mx(peak_z,n->p.z);
        if (!valid_vec(n->p) || !valid_vec(n->v) || ab(n->p.x)>2000 ||
            ab(n->p.y)>2000 || ab(n->p.z)>1000) { bad=1; return; }
    }
#ifdef DRIVE_TESTING
    trace_boundary(&world);
#endif
    drive_forces(&world);
#ifdef DRIVE_TESTING
    trace_forces(&world);
#endif
    for (int i=0;i<NN;++i) if (!valid_vec(car[i].f)) { bad=1; return; }
}
int advance(int count) {
    if (!world.prepared || count<0 || count>2000) return -1;
    for (int i=0;i<count && !bad;++i) one();
    return bad ? -1 : 0;
}
float *snapshot(void) {
    if (!world.prepared) return pose;
    float old_cos=cosine, old_sin=sine;
    chassis();
    float qw=sq(mx(0,(1+cosine)*.5f)), qy=__builtin_copysignf(sq(mx(0,(1-cosine)*.5f)),sine);
    float lo=DRIVE_MAX_FLOAT,hi=-DRIVE_MAX_FLOAT;
    for (int i=0;i<NN;++i) {
        int k=7*i;
        pose[k]=car[i].p.x-nodes[i][0]; pose[k+1]=car[i].p.z-nodes[i][2];
        pose[k+2]=nodes[i][1]-car[i].p.y;
        pose[k+3]=0; pose[k+4]=qy; pose[k+5]=0; pose[k+6]=qw;
        lo=mn(lo,car[i].p.z); hi=mx(hi,car[i].p.z);
    }
    stats[0]=center.x-.058f; stats[1]=center.z+.03f; stats[2]=-center.y;
    stats[3]=-cosine; stats[4]=sine;
    stats[5]=sq(velocity.x*velocity.x+velocity.y*velocity.y)*3.6f;
    stats[6]=(float)world.broken; stats[7]=(float)world.steps;
    stats[8]=(float)contacts; stats[9]=(float)bad;
    stats[10]=velocity.z; stats[11]=peak_z;
    for (int j=0;j<4;++j) stats[12+j]=loads[j];
    stats[16]=lo; stats[17]=hi;
    cosine=old_cos; sine=old_sin;
    return pose;
}
float *telemetry(void) { return stats; }
#endif /* DRIVE_WITH_VEHICLE */

#if defined(DRIVE_FREESTANDING)
#ifdef _WIN32
int _fltused=0;
#endif
typedef __SIZE_TYPE__ drive_size;
void *memset(void *p, int value, drive_size count) {
    unsigned char *out=(unsigned char *)p;
    for (drive_size i=0;i<count;++i) out[i]=(unsigned char)value;
    return p;
}
void *memcpy(void *p,const void *q,drive_size count) {
    unsigned char *out=(unsigned char *)p;
    const unsigned char *in=(const unsigned char *)q;
    for (drive_size i=0;i<count;++i) out[i]=in[i];
    return p;
}
#endif
#endif /* implementation */
