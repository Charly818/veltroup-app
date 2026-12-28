// Turns a made-up object in front of a made-up sensor and compares the result with the truth.
//   g++ -O3 -march=native -std=c++17 -I Fusion scripts/fusion_sim.cpp Fusion/Fusion.cpp -lpthread -o /tmp/fusion_sim
//   /tmp/fusion_sim truedepth|lidar [size in metres] [hand] [out.ppm prefix] [key=value ...]
// Keys: back=0.15   a still, patterned surface (shirt, table) that far behind the object; without it the room is empty
//       skip=3      the phone keeps up with every third frame only
//       blind=1     the hand is not recognised at all, blind=0.5 in half of the frames
//       arm=1       a forearm that stays put while the wrist turns
//       flat=1      a phone 1.5 cm thick instead of the toy
//       gone=1      after 60% of the time the object is taken away, only the background stays; gone=2 a plain box comes instead
//       holes=0.1   share of the depth image without data
#include "Fusion.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <random>
#include <string>
#include <thread>
#include <vector>

struct P { double x, y, z; };
static P operator+(P a, P b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static P operator*(P a, double s) { return {a.x * s, a.y * s, a.z * s}; }
static double len(P a) { return std::sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
static double sz = 0.12;     // object height
static bool hand = false, flat = false;

static double box(P p, P c, P h, double r) {
    double x = std::fabs(p.x - c.x) - h.x + r, y = std::fabs(p.y - c.y) - h.y + r, z = std::fabs(p.z - c.z) - h.z + r;
    return len({std::max(x, 0.), std::max(y, 0.), std::max(z, 0.)}) + std::min(0., std::max(x, std::max(y, z))) - r;
}
static double ball(P p, P c, double r) { return len({p.x - c.x, p.y - c.y, p.z - c.z}) - r; }
/// A toy of unit height: body, head with a nose, two different arms, feet.
static double toy(P q) {
    if (flat) return std::min(box(q, {0, 0, 0}, {0.24 * sz, 0.5 * sz, 0.0075}, 0.005), box(q, {-0.11 * sz, -0.33 * sz, -0.007}, {0.09 * sz, 0.1 * sz, 0.003}, 0.002));
    P p = q * (1 / sz);
    double d = box(p, {0, 0.05, 0}, {0.2, 0.24, 0.14}, 0.06);
    d = std::min(d, ball(p, {0.02, -0.32, 0}, 0.18));
    d = std::min(d, ball(p, {0.02, -0.3, 0.19}, 0.05));
    d = std::min(d, box(p, {0.27, 0, 0.05}, {0.05, 0.16, 0.06}, 0.03));
    d = std::min(d, box(p, {-0.3, -0.1, 0}, {0.12, 0.05, 0.05}, 0.03));
    d = std::min(d, box(p, {0.1, 0.4, 0.05}, {0.08, 0.1, 0.12}, 0.03));
    d = std::min(d, box(p, {-0.1, 0.4, 0.05}, {0.08, 0.1, 0.12}, 0.03));
    return d * sz;
}
static void paint(P q, double c[3]) {
    P p = q * (1 / sz);
    double s = std::sin(p.x * 23) * std::sin(p.y * 19 + 1) * std::sin(p.z * 21 + 2) + 0.5 * std::sin(p.x * 9 + p.y * 13 - p.z * 7);
    c[0] = 130 + 70 * s; c[1] = 110 + 60 * std::sin(p.y * 11) ; c[2] = 120 - 60 * s;
}

int main(int argc, char **argv) {
    bool lidar = argc > 1 && !std::strcmp(argv[1], "lidar");
    if (argc > 2) sz = std::atof(argv[2]);
    double back = 0, blind = 0, holes = 0; int skip = 1, gone = 0; bool arm = false;
    while (argc > 1 && std::strchr(argv[argc - 1], '=')) {
        std::string a = argv[--argc]; double v = std::atof(a.c_str() + a.find('=') + 1);
        if (a[0] == 'b' && a[1] == 'a') back = v; else if (a[0] == 'b') blind = v;
        else if (a[0] == 's') skip = (int)v; else if (a[0] == 'a') arm = v > 0; else if (a[0] == 'h') holes = v;
        else if (a[0] == 'f') flat = v > 0; else if (a[0] == 'g') gone = (int)v;
    }
    hand = argc > 3 && !std::strcmp(argv[3], "hand");
    const int W = lidar ? 320 : 640, H = lidar ? 240 : 480;
    const double fx = W * 0.92, fy = fx, cx = W / 2. - 0.5, cy = H / 2. - 0.5, D = lidar ? 0.40 : 0.32;
    // Published numbers: TrueDepth errors 0.2-1 mm, LiDAR about 1 cm with a depth image smoothed from a few hundred points.
    const double noise = lidar ? 0.004 : 0.0006;
    const int blur = lidar ? 6 : 1;
    FusionConfig cfg = lidar ? FusionConfig{128, 0.36f, 0.015f, 0.15f, 0.55f} : FusionConfig{176, 0.28f, 0.006f, 0.12f, 0.6f};
    Fusion *f = fusion_create(cfg);
    const int frames = 420;
    double worst = 0, last = 0, ms = 0;
    int lostCount = 0, wrong = 0;
    bool first = true;
    std::vector<float> depth(W * H), clean(W * H);
    std::vector<uint8_t> bgra(W * H * 4), mask(W * H);
    std::mt19937 rng(1);
    std::normal_distribution<double> g(0, 1);
    double R0inv[9] = {}, model0[3] = {}, midR[9] = {}, midT[3] = {};
    for (int k = 0; k < frames; k += skip) {
        // One full turn with the other axis rocking, slightly shaky, like wrists do.
        double t = (double)k / (frames - 60), yaw = 2 * M_PI * std::min(1.1, t), pitch = 0.7 * std::sin(2 * M_PI * t * 1.5) + 0.01 * std::sin(k * 0.9);
        double ty = 0.01 * std::sin(k * 0.11), tx = 0.012 * std::sin(k * 0.07), tz = D + 0.01 * std::sin(k * 0.05);
        double a = std::cos(yaw), b = std::sin(yaw), c = std::cos(pitch), s = std::sin(pitch);
        double R[9] = {a, 0, b, s * b, c, -s * a, -c * b, s, c * a};    // object -> camera, Rx(pitch) Ry(yaw)
        const bool away = gone && k > frames * 0.6;
        auto work = [&](int y0, int y1) {
            for (int y = y0; y < y1; y++)
                for (int x = 0; x < W; x++) {
                    P d{(x - cx) / fx, (y - cy) / fy, 1};
                    double L = len(d), z = tz - 0.8 * sz;
                    int i = y * W + x; clean[i] = 0; mask[i] = 0;
                    uint8_t *px = &bgra[i * 4]; px[0] = px[1] = px[2] = 40;
                    bool hit = false, skin = false;
                    for (int st = 0; st < 90 && z < tz + 0.8 * sz; st++) {
                        P q = d * z + P{-tx, -ty, -tz};
                        P o{R[0] * q.x + R[3] * q.y + R[6] * q.z, R[1] * q.x + R[4] * q.y + R[7] * q.z, R[2] * q.x + R[5] * q.y + R[8] * q.z};
                        double v = !away ? toy(o) : gone == 1 ? 1 : box(o, {0, 0, 0}, {0.4 * sz, 0.3 * sz, 0.2 * sz}, 0.01), hv = 1;
                        if (hand && !(away && gone == 1)) {   // fingers around the legs, re-gripped at half time to the head
                            double yy = k < frames / 2 ? 0.42 * sz : -0.42 * sz;
                            hv = box(o, {0.12 * sz, yy, 0}, {0.16 * sz, 0.05 * sz, 0.24 * sz}, 0.04 * sz);
                        }
                        if (std::min(v, hv) < 0.0001) {
                            hit = true; skin = hv < v;
                            double col[3] = {225, 170, 140};
                            if (!skin && !away) paint(o, col);
                            if (!skin && away) col[0] = col[1] = col[2] = 235;
                            // a fixed lamp from above: brightness changes while turning
                            double e = 1e-4, gy = 0;
                            { P o2 = o + P{R[3], R[4], R[5]} * e; gy = (toy(o2) - v) / e; }
                            double lamp = 0.75 - 0.25 * gy;
                            for (int q2 = 0; q2 < 3; q2++) px[2 - q2] = (uint8_t)std::min(255., std::max(0., col[q2] * lamp));
                            break;
                        }
                        z += std::min(v, hv) / L * 0.95;
                    }
                    if (arm) {               // from the grip down and out of the picture, away from the camera
                        double r = 0.03, zz = tz - 0.1;
                        P from{tx, ty + 0.55 * sz + 0.03, tz + 0.01}, to{tx - 0.08, ty + 0.55 * sz + 0.33, tz + 0.12};
                        P ax{to.x - from.x, to.y - from.y, to.z - from.z}; double l2 = ax.x * ax.x + ax.y * ax.y + ax.z * ax.z;
                        for (int st = 0; st < 60 && zz < tz + 0.3 && !(hit && zz > z); st++) {
                            P q = d * zz + from * -1; double h = std::clamp((q.x * ax.x + q.y * ax.y + q.z * ax.z) / l2, 0., 1.);
                            double v = len(q + ax * -h) - r;
                            if (v < 0.0003) { hit = true; skin = true; z = zz; px[2] = 200; px[1] = 150; px[0] = 125; break; }
                            zz += v / L;
                        }
                    }
                    clean[i] = hit ? z : back > 0 ? tz + back + 0.01 * std::sin(d.x * 14) * std::sin(d.y * 11) : 0.9;
                    if (!hit && back > 0) { px[0] = 90 + 50 * std::sin(d.x * 60); px[1] = 90 + 50 * std::sin(d.y * 50 + d.x * 20); px[2] = 100; }
                    if (skin) mask[i] = 1;
                }
        };
        std::vector<std::thread> th;
        for (int q = 0; q < 4; q++) th.emplace_back(work, H * q / 4, H * (q + 1) / 4);
        for (auto &q : th) q.join();
        // Sensor: smoothing over neighbours, then noise that is correlated between pixels.
        const int cell = lidar ? 10 : 3;
        std::vector<float> n((W / cell + 2) * (H / cell + 2));
        for (auto &v : n) v = g(rng) * noise;
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++) {
                double sum = 0; int cnt = 0;
                for (int v = -blur; v <= blur; v += std::max(1, blur / 2)) for (int u = -blur; u <= blur; u += std::max(1, blur / 2)) {
                    int xx = x + u, yy = y + v;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
                    if (std::fabs(clean[yy * W + xx] - clean[y * W + x]) < (lidar ? 0.05 : 0.004)) { sum += clean[yy * W + xx]; cnt++; }
                }
                double u = (double)x / cell, v = (double)y / cell; int iu = u, iv = v; u -= iu; v -= iv; int S = W / cell + 2;
                double e = (n[iv * S + iu] * (1 - u) + n[iv * S + iu + 1] * u) * (1 - v) + (n[(iv + 1) * S + iu] * (1 - u) + n[(iv + 1) * S + iu + 1] * u) * v;
                depth[y * W + x] = sum / cnt + e;
            }
        if (holes > 0) for (int q = 0; q < holes * W * H / 25; q++) {
            int x = rng() % (W - 5), y = rng() % (H - 5);
            for (int v = 0; v < 5; v++) for (int u = 0; u < 5; u++) depth[(y + v) * W + x + u] = NAN;
        }
        if (blind > 0 && (rng() % 1000) < blind * 1000) std::fill(mask.begin(), mask.end(), 0);
        FusionFrame fr{depth.data(), W, H, (float)fx, (float)fy, (float)cx, (float)cy, bgra.data(), W, H, W * 4, mask.data()};
        auto t0 = std::chrono::steady_clock::now();
        FusionStatus st = fusion_add(f, &fr);
        ms += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
        if (away) { wrong += st == FusionTracking; continue; }
        if (st != FusionTracking) { lostCount++; continue; }
        float m[12]; fusion_pose(f, m);                  // model -> camera
        // model -> object must stay constant; measure how far it wanders
        double Q[9], T[3];
        for (int i = 0; i < 3; i++) {
            for (int j = 0; j < 3; j++) Q[i * 3 + j] = R[i] * m[j] + R[3 + i] * m[4 + j] + R[6 + i] * m[8 + j];
            T[i] = R[i] * (m[3] - tx) + R[3 + i] * (m[7] - ty) + R[6 + i] * (m[11] - tz);
        }
        if (k / skip == frames / 2 / skip) { std::memcpy(midR, Q, sizeof Q); std::memcpy(midT, T, sizeof T); }   // the first pose is the least accurate one
        if (first) { std::memcpy(R0inv, Q, sizeof Q); std::memcpy(model0, T, sizeof T); first = false; }
        double e = 0;   // largest shift over points of the object
        for (int q = 0; q < 6; q++) {
            double p[3] = {}; p[q / 2] = (q % 2 ? 0.5 : -0.5) * sz;
            // point in model coordinates by the first pose, then by the current one
            double v[3], r = 0;
            for (int i = 0; i < 3; i++) v[i] = R0inv[i] * (p[0] - model0[0]) + R0inv[3 + i] * (p[1] - model0[1]) + R0inv[6 + i] * (p[2] - model0[2]);
            for (int i = 0; i < 3; i++) { double w = Q[i * 3] * v[0] + Q[i * 3 + 1] * v[1] + Q[i * 3 + 2] * v[2] + T[i] - p[i]; r += w * w; }
            e = std::max(e, std::sqrt(r));
        }
        worst = std::max(worst, e); last = e;
        if (k % 60 == 0) std::printf("  frame %d drift %.1f mm\n", k, e * 1000);
    }
    auto t0 = std::chrono::steady_clock::now();
    FusionMesh *mesh = fusion_extract(f);
    double ex = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    std::printf("%s object %.0f mm%s: lost %d/%d, drift worst %.1f end %.1f mm, %.0f ms/frame, extract %.0f ms\n", lidar ? "LiDAR" : "TrueDepth",
                sz * 1000, hand ? " in hand" : "", lostCount, (frames + skip - 1) / skip, worst * 1000, last * 1000, ms * skip / frames, ex);
    if (gone) std::printf("  %d frames of something else were added\n", wrong);
    if (!mesh) { std::puts("no mesh"); return 1; }
    // mesh -> object by the middle pose
    double sum = 0, sq = 0; std::vector<double> err; double cerr = 0;
    for (int i = 0; i < mesh->vertexCount; i++) {
        double v[3] = {mesh->positions[i * 3], -mesh->positions[i * 3 + 1], -mesh->positions[i * 3 + 2]}, p[3];
        for (int j = 0; j < 3; j++) p[j] = midR[j * 3] * v[0] + midR[j * 3 + 1] * v[1] + midR[j * 3 + 2] * v[2] + midT[j];
        double d = toy({p[0], p[1], p[2]}); sum += d; sq += d * d; err.push_back(std::fabs(d));
        double col[3]; paint({p[0], p[1], p[2]}, col);
        int tx = std::min(2047, (int)(mesh->uvs[i * 2] * 2048)), ty = std::min(2047, (int)((1 - mesh->uvs[i * 2 + 1]) * 2048));
        cerr += std::fabs(mesh->rgba[(ty * 2048 + tx) * 4] - col[0] * 0.8);
    }
    std::sort(err.begin(), err.end());
    std::printf("  mesh %d triangles, error mean %.2f median %.2f p95 %.2f mm, bias %.2f mm, colour %.0f/255\n", mesh->triangleCount, 1000 * std::sqrt(sq / err.size()),
                1000 * err[err.size() / 2], 1000 * err[err.size() * 95 / 100], 1000 * sum / err.size(), cerr / err.size());
    if (argc > 4) {
        std::vector<uint8_t> img(480 * 360 * 4);
        fusion_render(f, 480, 360, img.data());
        std::string n = argv[4];
        FILE *o = std::fopen((n + ".ppm").c_str(), "wb"); std::fprintf(o, "P6 480 360 255\n");
        for (int i = 0; i < 480 * 360; i++) std::fwrite(&img[i * 4], 1, 3, o); std::fclose(o);
        o = std::fopen((n + ".obj").c_str(), "w");
        for (int i = 0; i < mesh->vertexCount; i++) std::fprintf(o, "v %f %f %f\n", mesh->positions[i * 3], mesh->positions[i * 3 + 1], mesh->positions[i * 3 + 2]);
        for (int i = 0; i < mesh->triangleCount; i++) std::fprintf(o, "f %u %u %u\n", mesh->indices[i * 3] + 1, mesh->indices[i * 3 + 1] + 1, mesh->indices[i * 3 + 2] + 1);
        std::fclose(o);
    }
    fusion_mesh_free(mesh); fusion_destroy(f);
}
