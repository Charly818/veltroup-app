// Builds a model from a depth sensor while the object is turned in front of it.
// Plain C interface: Swift calls it in the app, scripts/fusion_sim.cpp tests the same code on a computer.
#pragma once
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct Fusion Fusion;

typedef struct {
    int resolution;      // voxels along a side of the cube
    float side;          // metres, side of the cube that must hold the object
    float truncation;    // metres, thickness of the band around the surface; grows with sensor noise
    float minDepth, maxDepth;
} FusionConfig;

/// Depth in metres, 0 or NaN where unknown. The camera looks along +Z, X right, Y down.
typedef struct {
    const float *depth;
    int width, height;
    float fx, fy, cx, cy;        // for the depth image
    const uint8_t *bgra;         // same field of view as depth, any size
    int colorWidth, colorHeight, colorStride;
    const uint8_t *exclude;      // hand mask of the depth size, non-zero = ignore; may be NULL
} FusionFrame;

typedef enum {
    FusionWaiting = 0,   // nothing at the centre of the view yet
    FusionTracking = 1,
    FusionLost = 2       // the last frame did not fit the model and was not added
} FusionStatus;

/// What the last frame looked like, to tell the user what is wrong.
typedef struct {
    float distance;      // metres to whatever is at the centre of the view, 0 when unknown
    float covered;       // share of the centre hidden by the hand mask
    float known;         // share of the rest of the centre that has depth
    float overlap;       // share of the object that agrees with the model
    float error;         // metres, between the two
} FusionInfo;

typedef struct {
    int vertexCount, triangleCount, textureSize;
    float *positions;    // xyz, metres, Y up
    float *normals;
    float *uvs;          // V grows upwards
    uint32_t *indices;
    uint8_t *rgba;       // textureSize², first row is the top
} FusionMesh;

Fusion *fusion_create(FusionConfig config);
void fusion_destroy(Fusion *);
FusionStatus fusion_add(Fusion *, const FusionFrame *);
/// Frames that were added to the model.
int fusion_frames(const Fusion *);
FusionInfo fusion_info(const Fusion *);
/// Row-major 3x4 transform from the model to the camera of the last added frame.
void fusion_pose(const Fusion *, float out[12]);
/// The model as the sensor sees it now. RGBA, transparent where there is no model.
void fusion_render(Fusion *, int width, int height, uint8_t *rgba);
/// NULL when there is not enough data.
FusionMesh *fusion_extract(Fusion *);
void fusion_mesh_free(FusionMesh *);

#ifdef __cplusplus
}
#endif
