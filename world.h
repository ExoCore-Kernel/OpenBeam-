#ifndef DRIVELAB_WORLD_H
#define DRIVELAB_WORLD_H
#include "drive_core.h"
#ifdef __cplusplus
extern "C" {
#endif
/* One scene per module. All data passed by copy, rows are float32 in SI units.
 * Nodes can carry a glass damage bit in column 9. Lower tick rates use
 * internal substeps at 8 kHz or above. Call begin, then submit each numbered row via buffer and put, then start.
 * The importer in import.js and the schema below define row order. */
enum LabRow { LAB_NODE, LAB_BEAM, LAB_FACE, LAB_BAR, LAB_SLIDER, LAB_ACTUATOR,
              LAB_WHEEL, LAB_ENGINE, LAB_TORQUE, LAB_RATIO, LAB_TERRAIN };
DRIVE_API int lab_begin(int nodes,int beams,int fixed,int hz,float gravity);
DRIVE_API float *lab_buffer(void); /* 64 floats */
DRIVE_API int lab_put(int kind,int index);
DRIVE_API int lab_start(float speed_mps,float lift,float wall_distance,int self_collision);
/* After start, before stepping, put a single record from panels.js into lab_buffer.
  * Slots 0..3 are bonnet, left door, right door, boot. Command 0 closes, 1 opens,
  * 2 unlatches. Status gives 4 angles (degrees), 4 modes, then 4 rates (rad/s).
  * Modes are -1 absent, 0 latched, 1 open, 2 closing, 3 broken latch, 4 free, 5 detached. */
DRIVE_API int lab_panel(int index);
DRIVE_API int lab_panel_command(int index,int mode);
DRIVE_API float *lab_panel_status(void);
DRIVE_API int lab_step(int ticks,float throttle,float steering,float brake,float handbrake,int gear);
DRIVE_API float *lab_field(float x,float y,float metres,float friction);
DRIVE_API float *lab_pose(void); /* x,y,z,vx,vy,vz per node */
DRIVE_API float *lab_status(void); /* see engine.js */
DRIVE_API unsigned char *lab_broken(void);
DRIVE_API unsigned char *lab_attached(void); /* main assembly membership per node */
DRIVE_API double lab_ray(float ox,float oy,float oz,float dx,float dy,float dz,double limit);
/* After start, register a pair of mounts. Fraction is the strain threshold for a sustained impact.
 * Bits 0 and 1 are engine and radiator. See damage.js for the other bits. */
DRIVE_API int lab_watch(int bit,int a,int b,float fraction);
DRIVE_API int lab_fail(int bits);
DRIVE_API unsigned lab_wheel_contacts(void);
DRIVE_API int lab_puncture(int wheel);
DRIVE_API int lab_impulse(int node,float ix,float iy,float iz);
#ifdef __cplusplus
}
#endif
#endif
