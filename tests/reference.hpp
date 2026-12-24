// Linux x86-64 numerical comparison fixture for ONE SHA-256 pinned DLL.
// No module entry point, TLS, networking, filesystem or Lua imports are run.
// Only the selected physics methods on local arrays are used. Do not change
// the accepted image without re-verifying every method signature and layout.
#include <algorithm>
#include <array>
#include <bit>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <random>
#include <stdexcept>
#include <vector>
#include <string>
#include <openssl/sha.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <asm/prctl.h>
#include <unistd.h>
#include <signal.h>
#include <ucontext.h>
#define DRIVE_DECLARATIONS_ONLY
#include "../drive_core.c"
using byte=uint8_t;
using Bytes=std::vector<byte>;
using std::memcpy;
#define WIN __attribute__((ms_abi))
static uint16_t u16(const byte *p) { uint16_t x; memcpy(&x,p,2); return x; }
static uint32_t u32(const byte *p) { uint32_t x; memcpy(&x,p,4); return x; }
static uint64_t u64(const byte *p) { uint64_t x; memcpy(&x,p,8); return x; }
static float flt(const byte *p) { float x; memcpy(&x,p,4); return x; }
static void put32(byte *p,uint32_t x) { memcpy(p,&x,4); }
static void put64(byte *p,uint64_t x) { memcpy(p,&x,8); }
static void fp(byte *p,float x) { memcpy(p,&x,4); }
static void ptr(byte *p,const void *x) { put64(p,(uintptr_t)x); }
static void *WIN clear_mem(void *p,int c,size_t n) { return n?memset(p,c,n):p; }
static void *WIN copy_mem(void *p,const void *q,size_t n) { return n?memcpy(p,q,n):p; }
static void *WIN move_mem(void *p,const void *q,size_t n) { return n?memmove(p,q,n):p; }
static void *WIN alloc_mem(size_t n) { return malloc(n); }
static void WIN free_mem(void *p) { free(p); }
static void *WIN aligned_alloc_test(size_t n,size_t align){void *p=nullptr;return posix_memalign(&p,align,n)?nullptr:p;}
static int WIN single_thread_mutex(void *){return 0;}
static unsigned WIN single_cpu(){return 1;}
static byte *base;
static void fault(int, siginfo_t *info, void *u) {
    auto pc=((ucontext_t*)u)->uc_mcontext.gregs[REG_RIP];
    char buf[150]; int n=snprintf(buf,sizeof buf,"Fault, address %p, reference RVA %lx\n",info->si_addr,(unsigned long)pc-(uintptr_t)base);
    write(2,buf,n); _exit(11);
}
struct Reference {
    uintptr_t saved_gs=0;
    std::array<uintptr_t,4> teb{};
    static constexpr size_t size=0x167000;
    explicit Reference(const char *path) {
        std::ifstream in(path,std::ios::binary|std::ios::ate);
        if (!in || in.tellg()!=1449080) throw std::runtime_error("Expected the supplied July 2026 DLL");
        Bytes f(1449080); in.seekg(0); in.read((char*)f.data(),f.size());
        byte digest[32]; SHA256(f.data(),f.size(),digest);
        char hex[65]; for(int i=0;i<32;++i) snprintf(hex+2*i,3,"%02x",digest[i]);
        if (strcmp(hex,"83ec58b9a8cdf40dfd68eeae4d39f1e6d65447a154d7f175d9893679cad7de7c"))
            throw std::runtime_error("The reference DLL has the wrong SHA-256");
        if (!geteuid()) throw std::runtime_error("Use an unprivileged account");
        rlimit cpu{120,120}; setrlimit(RLIMIT_CPU,&cpu);
        if (prctl(PR_SET_NO_NEW_PRIVS,1,0,0,0)) throw std::runtime_error("no_new_privs");
        base=(byte*)mmap(nullptr,size,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);
        if(base==MAP_FAILED) throw std::runtime_error("mmap");
        // The pinned image uses the three following code and data sections.
        memcpy(base+0x1000,f.data()+0x400,0x127113);
        memcpy(base+0x129000,f.data()+0x127600,0x25e94);
        memcpy(base+0x14f000,f.data()+0x14d600,0x2c00);
        for(size_t i=0;i+8<=0xc78;) {
            auto block=f.data()+0x15e000+i;
            unsigned len=u32(block+4); if(!len)break;
            for(unsigned j=8;j<len;j+=2) {
                unsigned ent=u16(block+j); if(!ent)continue;
                unsigned pos=u32(block)+(ent&4095);
                if((ent>>12)!=10 || pos>size-8) throw std::runtime_error("relocation");
                put64(base+pos,u64(base+pos)+(uintptr_t)base-0x180000000ull);
            }
            i+=len;
        }
        memcpy(base+0x1558a0,base+0x12a2a0,16);
        memcpy(base+0x1558e0,base+0x12a2c0,16);
        put64(base+0x129320,(uintptr_t)copy_mem); put64(base+0x129328,(uintptr_t)move_mem);
        put64(base+0x129330,(uintptr_t)clear_mem);
        put64(base+0x1294b0,(uintptr_t)aligned_alloc_test);put64(base+0x1294a8,(uintptr_t)free_mem);
        put64(base+0x129280,(uintptr_t)single_thread_mutex);put64(base+0x129288,(uintptr_t)single_thread_mutex);put64(base+0x1292a0,(uintptr_t)single_cpu);
        put64(base+0x1294a0,(uintptr_t)alloc_mem); put64(base+0x1294b8,(uintptr_t)free_mem);
        if(mprotect(base+0x1000,0x128000,PROT_READ|PROT_EXEC) ||
           mprotect(base+0x129000,0x26000,PROT_READ)) throw std::runtime_error("mprotect");
        // The sorter's Win64 stack probe reads the lower limit from GS:16.
        if(syscall(SYS_arch_prctl,ARCH_GET_GS,&saved_gs) ||
           syscall(SYS_arch_prctl,ARCH_SET_GS,teb.data())) throw std::runtime_error("GS unavailable");
        struct sigaction sa{}; sa.sa_sigaction=fault; sa.sa_flags=SA_SIGINFO;
        sigaction(SIGSEGV,&sa,nullptr); sigaction(SIGBUS,&sa,nullptr);
        using GetRevision=const char *(WIN *)();
        const char *rev=((GetRevision)(base+0xa8410))();
        if(strcmp(rev,"62b455f473d94ad0f23777c2ec62675c1cc31561")) throw std::runtime_error("revision");
        printf("Reference %s\n",rev);
    }
    ~Reference() { syscall(SYS_arch_prctl,ARCH_SET_GS,saved_gs); munmap(base,size); }
};

// Pre-sized native arrays avoid the game's general object constructor.
struct Fixture {
    Bytes object, context, engine, primary, variant, limits, reset, idmap;
    Bytes original, meta, links, normals, node_extra, clusters;
    std::array<Bytes,7> groups;
    byte *o, *ctx; int nn,nb;
    void vec(int off, Bytes& v, bool empty=false) {
        auto a=v.data(); auto end=a+v.size();
        ptr(o+off,a); ptr(o+off+8,empty?a:end); ptr(o+off+16,end);
    }
    Fixture(int nn,int nb,int hz,float gravity):object(0xc1000),context(0x400),engine(0x400),
        primary(24*nb),variant(52*nb),limits(52*nb),reset(116*nb),idmap(2*nb),
        original(12*nn),meta(88*nn),links(32*nn),normals(16*nn),node_extra(52*nn),clusters(2*nn),
        o(object.data()),ctx(context.data()),nn(nn),nb(nb) {
        ptr(ctx+0x18,engine.data()); ptr(engine.data(),&o);
        float dt=float(1.0/hz);
        fp(base+0x14f094,dt); fp(base+0x14f098,float(hz));
        fp(engine.data()+0x1c,dt); fp(engine.data()+0x20,float(hz));
        engine[0xd8]=1; // bypass spatial collision index generation
        for(int j: {0,8,12}) put32(ctx+0x60+j,0x7fffffff);
        put32(o+0xa0658,nn); fp(o+0xa0878,gravity);
        vec(0xa02a0,primary); vec(0xa02b8,variant); vec(0xa02d0,limits);
        vec(0xa02e8,reset); vec(0xa0300,idmap);
        vec(0xa0438,normals); vec(0xa0450,meta); vec(0xa0468,node_extra);
        vec(0xa04f8,links); ptr(o+0xa0880,original.data()); ptr(o+0xbcf58,clusters.data());
        for(int k=0;k<7;++k) {groups[k].resize(4*nb); vec(0xa0318+24*k,groups[k],true);}
    }
    byte *pos(int i){return o+32+16*i;}
    byte *dyn(int i){return o+0xfa20+32*i;}
    void position(int i, DriveVec p) {
        auto q=pos(i); fp(q,p.x); fp(q+8,p.y); fp(q+12,p.z);
    }
    void node(int i, DriveVec p, DriveVec v, float m) {
        position(i,p); memcpy(original.data()+12*i,&p,12);
        memcpy(dyn(i)+12,&v,12);
        using Mass=void (WIN *)(void*,int,float);
        ((Mass)(base+0x92360))(o,i,m);
        fp(dyn(i)+8,flt(dyn(i)+28));
    }
    void beam(int i, const DriveSpec &d) {
        using Set=int (WIN *)(void*,int,int,int,float,float,float,float,float,float,float,float,float);
        using Support=void (WIN *)(void*,int,float,float,float,float);
        using Bounded=void (WIN *)(void*,int,float,float,float,float,float,float,float,float,float,float,float);
        using Pressure=void (WIN *)(void*,int,float,float,float,float,float);
        using Angle=void (WIN *)(void*,int,int,float,float);
        int idx=((Set)(base+0x71680))(o,i,d.a,d.b,d.strength,d.spring,d.damping,d.cutoff_hz,d.yield_force,
                                   d.compression_limit,d.extension_limit,d.yield_cap,d.precompression);
        if(idx!=i) throw std::runtime_error("native setBeam rejected fixture");
        switch(d.type) {
        case DRIVE_SUPPORT: ((Support)(base+0x71d40))(o,i,d.tension_spring,d.tension_damping,
                             d.transition_ratio,d.long_bound); break;
        case DRIVE_BOUNDED: ((Bounded)(base+0x71f90))(o,i,d.long_bound,d.short_bound,d.limit_spring,
                              d.limit_damping[0],d.limit_damping[1],d.rebound,d.high[0],d.high[1],
                              d.speed[0],d.speed[1],d.transition_metres); break;
        case DRIVE_PRESSURE: ((Pressure)(base+0x723c0))(o,i,d.pressure,d.surface,d.volume_factor,
                               d.burst_pressure,d.pressure_ceiling); break;
        case DRIVE_LBEAM: ((Angle)(base+0x72270))(o,i,d.pivot,d.tension_spring,d.tension_damping); break;
        }
    }
    void sort() {
        using Sort=void (WIN *)(void*);
        ((Sort)(base+0x6ec50))(o);
    }
    void integrate() {
        using Integrate=void (WIN *)(void*,int);
        ((Integrate)(base+0x222c0))(ctx,0);
    }
    void forces() {
        using Worker=void (WIN *)(void*,int,float);
        ((Worker)(base+0x27990))(ctx,0,flt(engine.data()+0x1c));
    }
};
