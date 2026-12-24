#ifndef DRIVE_PUBLIC_HEADER
#define DRIVE_PUBLIC_HEADER
/* The .c file houses the declarations as well as the implementation.
 * This wrapper exposes just the public API for multi-file builds. */
#define DRIVE_DECLARATIONS_ONLY
#include "drive_core.c"
#undef DRIVE_DECLARATIONS_ONLY
#endif
