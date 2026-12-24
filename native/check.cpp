// cl /std:c++17 /O2 check.cpp libbeamng.x64.lib
#include "engine.hpp"
int main(){
    native_beam::Owner scene;
    if(!scene)return 2;
    auto engine=scene.view();
    return engine.objects()!=0||engine.unstable()||engine.pairs()!=0;
}
