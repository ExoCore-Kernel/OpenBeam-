#ifndef ORIGINAL_BEAM_ENGINE_H
#define ORIGINAL_BEAM_ENGINE_H
/* Optional Win64 imports for the user's original library, separate from
 * DriveCore. BeamEngine is an opaque pointer managed by the native library.
 * Its C++ virtual interface and host callbacks are not declared here. */
#ifdef __cplusplus
extern "C" {
#endif
typedef struct BeamEngine BeamEngine;
__declspec(dllimport) void destroyBeamEngine(BeamEngine *engine);
__declspec(dllimport) BeamEngine *getBeamEngine(void);
__declspec(dllimport) const char *getBeamEngineRevision(void);
#ifdef __cplusplus
}
#endif
#endif
