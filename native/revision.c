/* cl /O2 revision.c libbeamng.x64.lib */
#include <stdio.h>
#include "beamengine.h"
int main(void) {
    const char *revision=getBeamEngineRevision();
    if (!revision) return 1;
    puts(revision);
    return 0;
}
