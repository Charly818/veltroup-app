// Dense fusion in the spirit of KinectFusion (Newcombe 2011), for an object that moves in front of a
// still sensor: every frame is aligned to the model built so far (point-to-plane + brightness), then
// averaged into a signed distance volume. The surface is taken out with surface nets.
#include "Fusion.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <mutex>
#include <vector>

#ifdef __APPLE__
#include <dispatch/dispatch.h>
#else
#include <thread>
#endif

namespace {

template <class F> void parallel(int count, F body) {
#ifdef __APPLE__
    dispatch_apply_f((size_t)count, DISPATCH_APPLY_AUTO, &body, [](void *c, size_t i) { (*static_cast<F *>(c))((int)i); });
#else
    static const int n = std::max(1u, std::thread::hardware_concurrency());
    std::atomic<int> next{0};
    std::vector<std::thread> threads;
    for (int t = 0; t < n; t++)
        threads.emplace_back([&] { for (int i; (i = next++) < count;) body(i); });
    for (auto &t : threads) t.join();
#endif
}

struct V3 {
    float x = 0, y = 0, z = 0;
    V3 operator+(V3 o) const { return {x + o.x, y + o.y, z + o.z}; }
    V3 operator-(V3 o) const { return {x - o.x, y - o.y, z - o.z}; }
    V3 operator*(float s) const { return {x * s, y * s, z * s}; }
};
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float length(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 unit(V3 a) { float l = length(a); return l > 0 ? a * (1 / l) : a; }

struct Pose {                    // p' = R p + t
    float r[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1};
    V3 t;
    V3 turn(V3 p) const {
        return {r[0] * p.x + r[1] * p.y + r[2] * p.z, r[3] * p.x + r[4] * p.y + r[5] * p.z, r[6] * p.x + r[7] * p.y + r[8] * p.z};
    }
    V3 operator*(V3 p) const { return turn(p) + t; }
    Pose operator*(const Pose &o) const {
        Pose p;
        for (int i = 0; i < 3; i++)
            for (int j = 0; j < 3; j++)
                p.r[i * 3 + j] = r[i * 3] * o.r[j] + r[i * 3 + 1] * o.r[3 + j] + r[i * 3 + 2] * o.r[6 + j];
        p.t = (*this) * o.t;
        return p;
    }
    Pose inverse() const {
        Pose p;
        for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) p.r[i * 3 + j] = r[j * 3 + i];
        p.t = p.turn(t) * -1;
        return p;
    }
    void normalize() {           // rounding errors add up over thousands of frames
        V3 a = unit({r[0], r[1], r[2]}), b = {r[3], r[4], r[5]};
        b = unit(b - a * dot(a, b));
        V3 c = cross(a, b);
        float n[9] = {a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z};
        std::copy(n, n + 9, r);
    }
};

Pose exponential(const double x[6]) {
    V3 w{(float)x[0], (float)x[1], (float)x[2]};
    float a = length(w);
    Pose p;
    if (a > 1e-9f) {
        V3 k = w * (1 / a);
        float s = std::sin(a), c = std::cos(a), d = 1 - c;
        float m[9] = {c + k.x * k.x * d, k.x * k.y * d - k.z * s, k.x * k.z * d + k.y * s,
                      k.y * k.x * d + k.z * s, c + k.y * k.y * d, k.y * k.z * d - k.x * s,
                      k.z * k.x * d - k.y * s, k.z * k.y * d + k.x * s, c + k.z * k.z * d};
        std::copy(m, m + 9, p.r);
    }
    p.t = {(float)x[3], (float)x[4], (float)x[5]};
    return p;
}

/// Solves the symmetric 6x6 system. False when some direction is not constrained by the data.
bool solve(double a[6][6], const double b[6], double x[6]) {
    double l[6][6] = {};
    for (int i = 0; i < 6; i++)
        for (int j = 0; j <= i; j++) {
            double s = a[i][j];
            for (int k = 0; k < j; k++) s -= l[i][k] * l[j][k];
            if (i == j) {
                if (s <= 1e-12) return false;
                l[i][i] = std::sqrt(s);
            } else l[i][j] = s / l[j][j];
        }
    double y[6];
    for (int i = 0; i < 6; i++) {
        y[i] = b[i];
        for (int k = 0; k < i; k++) y[i] -= l[i][k] * y[k];
        y[i] /= l[i][i];
    }
    for (int i = 5; i >= 0; i--) {
        x[i] = y[i];
        for (int k = i + 1; k < 6; k++) x[i] -= l[k][i] * x[k];
        x[i] /= l[i][i];
    }
    return true;
}

struct Camera { float fx, fy, cx, cy; int w, h; };

/// Points, normals and brightness on a pixel grid; `ok` marks valid pixels.
struct View {
    int w = 0, h = 0;
    std::vector<V3> p, n;
    std::vector<float> light;
    std::vector<uint8_t> ok, rgb;
    void resize(int nw, int nh) {
        w = nw; h = nh;
        size_t c = (size_t)w * h;
        p.resize(c); n.resize(c); light.assign(c, 0); ok.assign(c, 0); rgb.assign(c * 3, 0);
    }
};

/// Lighting changes as the object turns, local contrast much less.
void removeLocalMean(View &v) {
    const int r = 4;
    std::vector<float> out(v.light.size());
    parallel(v.h, [&](int y) {
        for (int x = 0; x < v.w; x++) {
            int i = y * v.w + x;
            if (!v.ok[i]) continue;
            float sum = 0; int count = 0;
            for (int b = std::max(0, y - r); b <= std::min(v.h - 1, y + r); b += 2)
                for (int a = std::max(0, x - r); a <= std::min(v.w - 1, x + r); a += 2)
                    if (v.ok[b * v.w + a]) { sum += v.light[b * v.w + a]; count++; }
            out[i] = count ? v.light[i] - sum / count : 0;
        }
    });
    v.light.swap(out);
}

struct Voxel {
    int16_t distance;            // of the truncation, scaled to 32767
    uint8_t weight;              // 0 = never seen
    uint8_t colorWeight;
    uint8_t rgb[4];
};

constexpr int kTrackWidth = 160;      // a big object is aligned on a grid like 160x120 over the whole view
constexpr int kTrackPoints = 4000;    // a small one on a finer grid around it

} // namespace

struct Fusion {
    FusionConfig c;
    int n;
    float voxel;
    std::vector<Voxel> grid;
    Pose pose;                   // model -> camera
    Pose motion;                 // last frame-to-frame movement, the first guess for the next one
    std::vector<Pose> keys;      // places to recover from
    int frames = 0, lost = 0;
    Camera camera{};
    FusionInfo info{};
    std::mutex lock;

    explicit Fusion(FusionConfig config) : c(config), n(config.resolution), voxel(config.side / config.resolution),
                                           grid((size_t)n * n * n) {}

    Voxel &at(int x, int y, int z) { return grid[((size_t)z * n + y) * n + x]; }
    const Voxel &at(int x, int y, int z) const { return grid[((size_t)z * n + y) * n + x]; }
    V3 toGrid(V3 p) const { float h = c.side / 2; return {(p.x + h) / voxel - 0.5f, (p.y + h) / voxel - 0.5f, (p.z + h) / voxel - 0.5f}; }
    V3 fromGrid(float x, float y, float z) const { float h = c.side / 2; return {(x + 0.5f) * voxel - h, (y + 0.5f) * voxel - h, (z + 0.5f) * voxel - h}; }

    /// Trilinear distance in truncation units. False next to unseen voxels.
    bool sample(V3 g, float &d) const {
        int x = (int)std::floor(g.x), y = (int)std::floor(g.y), z = (int)std::floor(g.z);
        if (x < 0 || y < 0 || z < 0 || x >= n - 1 || y >= n - 1 || z >= n - 1) return false;
        float a = g.x - x, b = g.y - y, e = g.z - z, sum = 0;
        const Voxel *v = &at(x, y, z);
        for (int k = 0; k < 8; k++) {
            const Voxel &q = v[(k & 1) + ((k >> 1) & 1) * n + (size_t)(k >> 2) * n * n];
            if (!q.weight) return false;
            sum += q.distance * ((k & 1) ? a : 1 - a) * ((k & 2) ? b : 1 - b) * ((k & 4) ? e : 1 - e);
        }
        d = sum / 32767;
        return true;
    }

    bool gradient(V3 g, V3 &out) const {
        float a, b;
        V3 r;
        if (!sample({g.x + 1, g.y, g.z}, a) || !sample({g.x - 1, g.y, g.z}, b)) return false;
        r.x = a - b;
        if (!sample({g.x, g.y + 1, g.z}, a) || !sample({g.x, g.y - 1, g.z}, b)) return false;
        r.y = a - b;
        if (!sample({g.x, g.y, g.z + 1}, a) || !sample({g.x, g.y, g.z - 1}, b)) return false;
        r.z = a - b;
        if (dot(r, r) < 1e-12f) return false;
        out = unit(r);
        return true;
    }

    /// Trilinear colour over the voxels that have one.
    bool color(V3 g, float out[3]) const {
        int x = (int)std::floor(g.x), y = (int)std::floor(g.y), z = (int)std::floor(g.z);
        if (x < 0 || y < 0 || z < 0 || x >= n - 1 || y >= n - 1 || z >= n - 1) return false;
        float a = g.x - x, b = g.y - y, e = g.z - z, total = 0, s[3] = {};
        const Voxel *v = &at(x, y, z);
        for (int k = 0; k < 8; k++) {
            const Voxel &q = v[(k & 1) + ((k >> 1) & 1) * n + (size_t)(k >> 2) * n * n];
            if (!q.colorWeight) continue;
            float w = ((k & 1) ? a : 1 - a) * ((k & 2) ? b : 1 - b) * ((k & 4) ? e : 1 - e) + 1e-4f;
            total += w;
            for (int i = 0; i < 3; i++) s[i] += w * q.rgb[i];
        }
        if (total <= 0) return false;
        for (int i = 0; i < 3; i++) out[i] = s[i] / total;
        return true;
    }

    /// Ray casting; the result is in model coordinates.
    void look(const Pose &from, const Camera &cam, View &v) const {
        v.resize(cam.w, cam.h);
        Pose back = from.inverse();
        float half = c.side / 2, step = c.truncation / voxel * 0.6f;
        parallel(cam.h, [&](int y) {
            for (int x = 0; x < cam.w; x++) {
                V3 d = unit(back.turn({(x - cam.cx) / cam.fx, (y - cam.cy) / cam.fy, 1})), o = back.t;
                float t0 = 0, t1 = 10;
                for (int k = 0; k < 3; k++) {
                    float oo = (&o.x)[k], dd = (&d.x)[k];
                    if (std::fabs(dd) < 1e-9f) { if (std::fabs(oo) > half) t1 = -1; continue; }
                    float a = (-half - oo) / dd, b = (half - oo) / dd;
                    t0 = std::max(t0, std::min(a, b)); t1 = std::min(t1, std::max(a, b));
                }
                if (t0 >= t1) continue;
                V3 g = toGrid(o + d * t0);
                float end = (t1 - t0) / voxel, last = 0, lastT = 0;
                bool had = false;
                for (float t = 0; t < end;) {
                    V3 q = g + d * t;
                    int a = (int)(q.x + 0.5f), b = (int)(q.y + 0.5f), e = (int)(q.z + 0.5f);
                    if (a < 0 || b < 0 || e < 0 || a >= n || b >= n || e >= n || !at(a, b, e).weight) { had = false; t += 1; continue; }
                    float s = at(a, b, e).distance / 32767.f;
                    if (s < 0.9f && !sample(q, s)) { had = false; t += 1; continue; }
                    if (had && last > 0 && s <= 0) {
                        float hit = lastT + (t - lastT) * last / (last - s), again;
                        V3 h = g + d * hit;
                        // One more secant step: the first interpolation spans several voxels.
                        if (sample(h, again)) h = h + d * (again * c.truncation / voxel);
                        V3 normal;
                        if (gradient(h, normal) && dot(normal, d) < 0) {
                            int i = y * cam.w + x;
                            v.p[i] = fromGrid(h.x, h.y, h.z);
                            v.n[i] = normal;
                            v.ok[i] = 1;
                            float rgb[3];
                            if (color(h, rgb)) {
                                for (int k = 0; k < 3; k++) v.rgb[i * 3 + k] = (uint8_t)rgb[k];
                                v.light[i] = (0.299f * rgb[0] + 0.587f * rgb[1] + 0.114f * rgb[2]) / 255;
                            }
                        }
                        break;
                    }
                    if (s < 0) break;            // came from behind the surface
                    last = s; lastT = t; had = true;
                    t += std::max(1.f, s * step);
                }
            }
        });
    }

    /// inliers: share of the pixels with model behind them that agree with it; overlap: share of all pixels that agree.
    struct Fit { bool ok = false; float inliers = 0, overlap = 0, error = 0; Pose pose; };

    /// Aligns the frame (camera coordinates) to the model seen from `reference`.
    Fit align(const View &frame, const View &model, const Pose &reference, const Camera &cam, Pose guess, int iterations) const {
        Pose toModel = guess.inverse(), refBack = reference.inverse();
        Fit fit;
        for (int it = 0; it < iterations; it++) {
            float reach = it < iterations / 3 ? c.truncation * 2.5f : c.truncation * 1.2f;
            struct Sum { double a[21] = {}, b[6] = {}, error = 0; int seen = 0, both = 0, hit = 0; };
            std::vector<Sum> sums(frame.h);
            parallel(frame.h, [&](int y) {
                Sum &s = sums[y];
                for (int x = 0; x < frame.w; x++) {
                    int i = y * frame.w + x;
                    if (!frame.ok[i]) continue;
                    V3 p = toModel * frame.p[i];
                    float h = c.side / 2;
                    if (std::fabs(p.x) > h || std::fabs(p.y) > h || std::fabs(p.z) > h) continue;
                    V3 q = reference * p;
                    if (q.z <= 0) continue;
                    float u = cam.fx * q.x / q.z + cam.cx, w = cam.fy * q.y / q.z + cam.cy;
                    int a = (int)std::lround(u), b = (int)std::lround(w);
                    if (a < 1 || b < 1 || a >= cam.w - 1 || b >= cam.h - 1) continue;
                    s.seen++;
                    int j = b * cam.w + a;
                    if (!model.ok[j]) continue;
                    s.both++;
                    V3 gap = model.p[j] - p;
                    if (dot(gap, gap) > reach * reach) continue;
                    if (dot(toModel.turn(frame.n[i]), model.n[j]) < 0.6f) continue;
                    s.hit++;
                    float e = dot(model.n[j], gap);
                    s.error += e * e;
                    auto add = [&](V3 dir, float value, float weight) {
                        V3 m = cross(p, dir);
                        double row[6] = {m.x, m.y, m.z, dir.x, dir.y, dir.z};
                        for (int r = 0, k = 0; r < 6; r++) {
                            for (int q = 0; q <= r; q++) s.a[k++] += weight * row[r] * row[q];
                            s.b[r] += weight * row[r] * value;
                        }
                    };
                    float huber = c.truncation * 0.25f, m = std::fabs(e);
                    add(model.n[j], e, m <= huber ? 1 : huber / m);
                    // Brightness keeps round and flat shapes from sliding.
                    if (model.ok[j - 1] && model.ok[j + 1] && model.ok[j - cam.w] && model.ok[j + cam.w]) {
                        float gx = (model.light[j + 1] - model.light[j - 1]) / 2, gy = (model.light[j + cam.w] - model.light[j - cam.w]) / 2;
                        float predicted = model.light[j] + gx * (u - a) + gy * (w - b), r = frame.light[i] - predicted;
                        V3 g{gx * cam.fx / q.z, gy * cam.fy / q.z, 0};
                        g.z = -(g.x * q.x + g.y * q.y) / q.z;
                        const float scale = 0.02f;           // metres per unit of brightness
                        float am = std::fabs(r);
                        if (am < 0.4f) add(refBack.turn(g) * scale, r * scale, am < 0.06f ? 1 : 0.06f / am);
                    }
                }
            });
            Sum t;
            for (auto &s : sums) {
                for (int k = 0; k < 21; k++) t.a[k] += s.a[k];
                for (int k = 0; k < 6; k++) t.b[k] += s.b[k];
                t.error += s.error; t.seen += s.seen; t.both += s.both; t.hit += s.hit;
            }
            if (t.hit < 120) return fit;
            double a[6][6], x[6];
            for (int r = 0, k = 0; r < 6; r++) for (int q = 0; q <= r; q++, k++) a[r][q] = a[q][r] = t.a[k];
            // A slight pull to the guess for directions that the data does not hold.
            for (int r = 0; r < 6; r++) a[r][r] += t.hit * (r < 3 ? 1e-6 : 1e-4);
            if (!solve(a, t.b, x)) return fit;
            toModel = exponential(x) * toModel;
            fit.inliers = (float)t.hit / std::max(1, t.both);
            fit.overlap = (float)t.hit / std::max(1, t.seen);
            fit.error = (float)std::sqrt(t.error / t.hit);
            double turn = std::sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]), move = std::sqrt(x[3] * x[3] + x[4] * x[4] + x[5] * x[5]);
            if (it > iterations / 3 && turn < 1e-4 && move < 1e-5) break;
        }
        toModel.normalize();
        fit.pose = toModel.inverse();
        fit.ok = true;
        return fit;
    }

    /// `object` marks the pixels of the object; the others only prove that the air before them is empty.
    void integrate(const std::vector<float> &depth, const std::vector<uint8_t> &object, const std::vector<float> &facing, const FusionFrame &f) {
        const float trunc = c.truncation;
        const float sx = (float)f.colorWidth / f.width, sy = (float)f.colorHeight / f.height;
        parallel(n, [&](int z) {
            for (int y = 0; y < n; y++) {
                V3 q = pose * fromGrid(0, (float)y, (float)z);
                V3 dx = pose.turn({voxel, 0, 0});
                for (int x = 0; x < n; x++, q = q + dx) {
                    if (q.z < c.minDepth * 0.5f) continue;
                    float iz = 1 / q.z, u = f.fx * q.x * iz + f.cx, w = f.fy * q.y * iz + f.cy;
                    int a = (int)(u + 0.5f), b = (int)(w + 0.5f);
                    if (u < 0 || w < 0 || a >= f.width || b >= f.height) continue;
                    int i = b * f.width + a;
                    float d = depth[i];
                    if (d <= 0) continue;
                    float s = d - q.z;
                    if (s < (object[i] ? -trunc : trunc)) continue;
                    Voxel &v = at(x, y, z);
                    if (s >= trunc && v.distance == 32767 && v.weight >= 20) continue;   // known air, most of the cube
                    float value = std::min(1.f, s / trunc);
                    // Far in front of the surface is empty air: enough to clear a hand that has moved away.
                    float weight = s >= trunc ? 1.f : 1 + 3 * facing[i];
                    float old = v.weight;
                    v.distance = (int16_t)std::lround((v.distance * old + value * 32767 * weight) / (old + weight));
                    v.weight = (uint8_t)std::min(100.f, old + weight);
                    if (std::fabs(s) < trunc * 0.6f && facing[i] > 0.3f && f.bgra) {
                        int cx = std::min(f.colorWidth - 1, (int)((u + 0.5f) * sx)), cy = std::min(f.colorHeight - 1, (int)((w + 0.5f) * sy));
                        const uint8_t *px = f.bgra + (size_t)cy * f.colorStride + cx * 4;
                        float cw = v.colorWeight, nw = 1 + 6 * facing[i] * facing[i];
                        for (int k = 0; k < 3; k++) v.rgb[k] = (uint8_t)std::lround((v.rgb[k] * cw + px[2 - k] * nw) / (cw + nw));
                        v.colorWeight = (uint8_t)std::min(120.f, cw + nw);
                    }
                }
            }
        });
    }

    FusionStatus add(const FusionFrame &f);
    bool confirmed(const Pose &at, const std::vector<float> &depth, const FusionFrame &f) const;
    std::vector<uint8_t> separate(const std::vector<float> &depth, float step, const Pose &guess, float middle) const;
    FusionMesh *extract() const;
};

/// Marks the object: everything joined to the model as it is expected now, or to the middle of the picture when
/// there is no model yet. A table or a shirt behind the object stands still, and being larger it would win the alignment.
std::vector<uint8_t> Fusion::separate(const std::vector<float> &depth, float step, const Pose &guess, float middle) const {
    const int w = camera.w, h = camera.h;
    std::vector<uint8_t> out((size_t)w * h);
    std::vector<int> queue;
    queue.reserve(out.size());
    auto seed = [&](int i) { if (!out[i]) { out[i] = 1; queue.push_back(i); } };
    if (frames) {
        const int s = std::max(1, w / 80);
        Camera small{camera.fx / s, camera.fy / s, (camera.cx + 0.5f) / s - 0.5f, (camera.cy + 0.5f) / s - 0.5f, w / s, h / s};
        View v;
        look(guess, small, v);
        for (int y = 0; y < small.h; y++)
            for (int x = 0; x < small.w; x++) {
                if (!v.ok[y * small.w + x]) continue;
                int i = (y * s + s / 2) * w + x * s + s / 2;
                if (depth[i] > 0 && std::fabs(depth[i] - (guess * v.p[y * small.w + x]).z) < (lost ? 0.04f : 0.02f)) seed(i);
            }
    }
    if ((!frames || lost) && middle > 0)
        for (int y = h * 2 / 5; y < h * 3 / 5; y++)
            for (int x = w * 2 / 5; x < w * 3 / 5; x++)
                if (int i = y * w + x; depth[i] > 0 && std::fabs(depth[i] - middle) < 0.03f) seed(i);
    const Pose back = guess.inverse();
    const float reach = c.side / 2 * (lost ? 1.6f : 1);
    for (size_t k = 0; k < queue.size(); k++) {
        const int i = queue[k], x = i % w, y = i / w;
        const float d = depth[i];
        V3 p = back * V3{(x - camera.cx) / camera.fx * d, (y - camera.cy) / camera.fy * d, d};
        if (std::fabs(p.x) > reach || std::fabs(p.y) > reach || std::fabs(p.z) > reach || d > c.maxDepth) { out[i] = 0; continue; }
        if (x > 0 && depth[i - 1] > 0 && std::fabs(depth[i - 1] - d) < step) seed(i - 1);
        if (x < w - 1 && depth[i + 1] > 0 && std::fabs(depth[i + 1] - d) < step) seed(i + 1);
        if (y > 0 && depth[i - w] > 0 && std::fabs(depth[i - w] - d) < step) seed(i - w);
        if (y < h - 1 && depth[i + w] > 0 && std::fabs(depth[i + w] - d) < step) seed(i + w);
    }
    return out;
}

/// The other way round: is everything that the model should show from here really in the picture? Alignment alone
/// is happy with any floor, bag or palm that offers a matching patch.
bool Fusion::confirmed(const Pose &at, const std::vector<float> &depth, const FusionFrame &f) const {
    const int w = f.width, h = f.height, s = std::max(1, w / 80);
    Camera small{f.fx / s, f.fy / s, (f.cx + 0.5f) / s - 0.5f, (f.cy + 0.5f) / s - 0.5f, w / s, h / s};
    View v;
    look(at, small, v);
    int agree = 0, through = 0, before = 0;
    double gap[3] = {};
    std::vector<V3> colors;
    for (int y = 0; y < small.h; y++)
        for (int x = 0; x < small.w; x++) {
            const int j = y * small.w + x, u = x * s + s / 2, t = y * s + s / 2;
            const float d = depth[t * w + u];
            if (!v.ok[j] || d <= 0 || dot(at.turn(v.n[j]), unit(at * v.p[j])) > -0.3f) continue;      // steep parts are noisy
            const float off = d - (at * v.p[j]).z;
            if (off > c.truncation) { through++; continue; }
            if (off < -c.truncation) { before++; continue; }
            agree++;
            if (f.bgra) {
                const uint8_t *px = f.bgra + (size_t)(t * f.colorHeight / h) * f.colorStride + u * f.colorWidth / w * 4;
                V3 difference;
                for (int k = 0; k < 3; k++) gap[k] += (&difference.x)[k] = (px[2 - k] - v.rgb[j * 3 + k]) / 255.f;
                colors.push_back(difference);
            }
        }
    if (agree < 12) return false;
    // Something in front may be a hand that was not recognised, so it counts less than a view right through the model.
    if (through + before * 0.4f > agree * 0.35f) return false;
    double color = 0;
    for (double g : gap) color = std::max(color, std::fabs(g / agree));
    if (color > 0.2) return false;
    // After a loss the shape alone is not enough: the back of a phone fits its front just as well.
    if (!lost || colors.empty()) return true;
    double pattern = 0;
    for (V3 q : colors) for (int k = 0; k < 3; k++) pattern += std::fabs((&q.x)[k] - gap[k] / agree);
    return pattern / colors.size() / 3 < 0.07;
}

FusionStatus Fusion::add(const FusionFrame &f) {
    const int w = f.width, h = f.height;
    camera = {f.fx, f.fy, f.cx, f.cy, w, h};
    std::vector<float> depth((size_t)w * h), facing((size_t)w * h);

    const float edge = std::max(0.004f, c.truncation * 0.8f);
    // Raw depth is full of small gaps. Left alone, each one tears a hole in the model and in the frame it is matched with.
    std::vector<float> whole((size_t)w * h);
    parallel(h, [&](int y) {
        for (int x = 0; x < w; x++) {
            int i = y * w + x;
            if (f.exclude && f.exclude[i]) continue;
            if (float d = f.depth[i]; d >= c.minDepth) { whole[i] = d; continue; }
            float sum = 0, lo = 100, hi = 0; int count = 0, sides = 0;
            for (int b = -3; b <= 3; b++)
                for (int a = -3; a <= 3; a++) {
                    if (x + a < 0 || y + b < 0 || x + a >= w || y + b >= h) continue;
                    int j = i + b * w + a;
                    float d = f.depth[j];
                    if (!(d >= c.minDepth) || (f.exclude && f.exclude[j])) continue;
                    sum += d; count++; lo = std::min(lo, d); hi = std::max(hi, d);
                    sides |= (a < 0 ? 1 : a > 0 ? 2 : 0) | (b < 0 ? 4 : b > 0 ? 8 : 0);
                }
            // Data all around and no jump in it: a gap in one surface, not the shadow beside an object.
            if (count >= 12 && sides == 15 && hi - lo < edge * 2) whole[i] = sum / count;
        }
    });
    // Pixels at depth edges hang in the air between the object and the background.
    parallel(h, [&](int y) {
        for (int x = 0; x < w; x++) {
            int i = y * w + x;
            float d = whole[i];
            if (d <= 0) continue;
            bool clean = x > 0 && y > 0 && x < w - 1 && y < h - 1;
            for (int j : {i - 1, i + 1, i - w, i + w}) {
                if (!clean) break;
                if (whole[j] > 0 && std::fabs(d - whole[j]) > edge) clean = false;
            }
            if (clean) depth[i] = d;
        }
    });

    // Too little to be seen by the rest of the code, but the screen can tell what is wrong.
    float middleDepth = 0;
    {
        std::vector<float> middle;
        int covered = 0, all = 0;
        for (int y = h * 2 / 5; y < h * 3 / 5; y += 2)
            for (int x = w * 2 / 5; x < w * 3 / 5; x += 2, all++) {
                int i = y * w + x;
                if (f.exclude && f.exclude[i]) covered++;
                else if (depth[i] > 0) middle.push_back(depth[i]);
            }
        info.covered = (float)covered / std::max(1, all);
        info.known = (float)middle.size() / std::max(1, all - covered);
        if (!middle.empty()) {
            std::nth_element(middle.begin(), middle.begin() + middle.size() / 3, middle.end());
            middleDepth = middle[middle.size() / 3];
        }
        info.distance = middleDepth;
        info.overlap = info.error = 0;
    }

    // A first view that nothing fits to was a bad one: begin again instead of staying lost for ever.
    if (frames && lost > 12 && frames < 30) {
        std::fill(grid.begin(), grid.end(), Voxel{});
        frames = lost = 0;
    }

    if (!frames) {
        // The object is whatever is at the centre of the screen, closer than the background.
        if (info.known < 0.33f || info.covered > 0.8f || middleDepth <= 0 || middleDepth > c.maxDepth) return FusionWaiting;
        float d = middleDepth;
        // The visible side is known, the thickness is not: the cube starts a quarter in front of it.
        pose = Pose();
        pose.t = V3{(w / 2.f - f.cx) / f.fx * d, (h / 2.f - f.cy) / f.fy * d, d} + V3{0, 0, c.side * 0.25f};
        motion = Pose();
        keys.assign(1, pose);
    }

    const std::vector<uint8_t> object = separate(depth, edge, lost || !frames ? pose : motion * pose, middleDepth);

    // Smoothed points and normals on a small grid for the alignment.
    struct Row { int count = 0, x0 = 1 << 20, x1 = -1; };
    std::vector<Row> rows(h);
    const Pose toModel = (lost ? pose : motion * pose).inverse();
    const float reach = c.side / 2 * (lost ? 1.6f : 1);     // a lost object may have moved
    parallel(h, [&](int y) {
        for (int x = 0; x < w; x++) {
            float d = depth[y * w + x];
            if (!object[y * w + x] || d > c.maxDepth) continue;
            V3 p = toModel * V3{(x - f.cx) / f.fx * d, (y - f.cy) / f.fy * d, d};
            if (std::fabs(p.x) > reach || std::fabs(p.y) > reach || std::fabs(p.z) > reach) continue;
            rows[y].count++; rows[y].x0 = std::min(rows[y].x0, x); rows[y].x1 = x;
        }
    });
    int count = 0, x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (int y = 0; y < h; y++) {
        // Lone pixels are noise, they would only stretch the window.
        if (rows[y].count < 4) continue;
        count += rows[y].count; y0 = std::min(y0, y); y1 = y;
        x0 = std::min(x0, rows[y].x0); x1 = std::max(x1, rows[y].x1);
    }
    if (!count) { if (frames) lost++; return frames ? FusionLost : FusionWaiting; }
    const int skip = std::clamp((int)std::lround(std::sqrt((float)count / kTrackPoints)), 1, std::max(1, (int)std::lround((float)w / kTrackWidth)));
    const int margin = 6 * skip;
    x0 = std::max(0, x0 - margin) / skip * skip; y0 = std::max(0, y0 - margin) / skip * skip;
    x1 = std::min(w, x1 + margin); y1 = std::min(h, y1 + margin);
    Camera small{f.fx / skip, f.fy / skip, (f.cx - x0 + 0.5f) / skip - 0.5f, (f.cy - y0 + 0.5f) / skip - 0.5f, (x1 - x0) / skip, (y1 - y0) / skip};
    if (small.w < 8 || small.h < 8) { if (frames) lost++; return frames ? FusionLost : FusionWaiting; }
    View frame;
    frame.resize(small.w, small.h);
    parallel(small.h, [&](int y) {
        for (int x = 0; x < small.w; x++) {
            float sum = 0;
            const int at = std::min(h - 1, y0 + y * skip + skip / 2) * w + std::min(w - 1, x0 + x * skip + skip / 2);
            const float centre = object[at] ? depth[at] : 0;
            int count = 0;
            if (centre <= 0 || centre > c.maxDepth) continue;
            for (int b = std::max(0, y0 + y * skip - 1); b < std::min(h, y0 + (y + 1) * skip + 1); b++)
                for (int a = std::max(0, x0 + x * skip - 1); a < std::min(w, x0 + (x + 1) * skip + 1); a++) {
                    float d = depth[b * w + a];
                    if (d > 0 && std::fabs(d - centre) < edge) { sum += d; count++; }
                }
            if (count < 3) continue;
            float d = sum / count;
            int i = y * small.w + x;
            frame.p[i] = {(x - small.cx) / small.fx * d, (y - small.cy) / small.fy * d, d};
            frame.ok[i] = 1;
            if (f.bgra) {
                float light = 0; int c2 = 0;
                int u0 = (x0 + x * skip) * f.colorWidth / w, u1 = std::max(u0 + 1, (x0 + (x + 1) * skip) * f.colorWidth / w);
                int v0 = (y0 + y * skip) * f.colorHeight / h, v1 = std::max(v0 + 1, (y0 + (y + 1) * skip) * f.colorHeight / h);
                int jump = std::max(1, (u1 - u0) / 3);
                for (int b = v0; b < v1; b += jump)
                    for (int a = u0; a < u1; a += jump, c2++) {
                        const uint8_t *px = f.bgra + (size_t)b * f.colorStride + a * 4;
                        light += 0.114f * px[0] + 0.587f * px[1] + 0.299f * px[2];
                    }
                frame.light[i] = light / c2 / 255;
            }
        }
    });
    std::vector<uint8_t> points = frame.ok;
    for (int y = 0; y < small.h; y++)
        for (int x = 0; x < small.w; x++) {
            int i = y * small.w + x;
            if (!points[i]) continue;
            frame.ok[i] = 0;
            if (x < 2 || y < 2 || x >= small.w - 2 || y >= small.h - 2) continue;
            if (!points[i - 2] || !points[i + 2] || !points[i - 2 * small.w] || !points[i + 2 * small.w]) continue;
            V3 a = frame.p[i + 2] - frame.p[i - 2], b = frame.p[i + 2 * small.w] - frame.p[i - 2 * small.w];
            if (std::fabs(a.z) > edge * 4 || std::fabs(b.z) > edge * 4) continue;
            V3 normal = unit(cross(b, a));
            if (dot(normal, frame.p[i]) > 0) normal = normal * -1;
            frame.n[i] = normal;
            frame.ok[i] = 1;
        }
    for (int y = y0; y < y0 + small.h * skip; y++)
        for (int x = x0; x < x0 + small.w * skip; x++) {
            int i = (y - y0) / skip * small.w + (x - x0) / skip;
            if (frame.ok[i]) facing[y * w + x] = std::max(0.f, -dot(frame.n[i], unit(frame.p[i])));
        }
    removeLocalMean(frame);

    if (frames) {
        View model;
        Fit best;
        // Steep limits: a wrongly placed frame spoils the model, a skipped one costs nothing.
        auto good = [&](const Fit &fit) { return fit.ok && fit.inliers > 0.5f && fit.overlap > 0.3f && fit.error < c.truncation * 0.35f; };
        auto attempt = [&](const Pose &reference, const Pose &guess, int iterations) {
            look(reference, small, model);
            removeLocalMean(model);
            Fit fit = align(frame, model, reference, small, guess, iterations);
            // Second look from the found place: more of the model is visible from there.
            if (fit.ok && iterations > 8) {
                look(fit.pose, small, model);
                removeLocalMean(model);
                fit = align(frame, model, fit.pose, small, fit.pose, 6);
            }
            if (fit.ok && (!best.ok || fit.overlap / (fit.error + 1e-3f) > best.overlap / (best.error + 1e-3f))) best = fit;
        };
        if (!lost) {
            Pose guess = motion * pose;
            attempt(guess, guess, 10);
            if (!good(best)) attempt(pose, pose, 14);
        } else {
            attempt(pose, pose, 14);
            // A few remembered views per frame, the object is somewhere near one of them.
            for (int k = 0; k < 3 && !good(best); k++) {
                Pose key = keys[(size_t)(lost * 3 + k) % keys.size()];
                float sum = 0; V3 middle; int count = 0;
                for (size_t i = 0; i < frame.ok.size(); i += 3) if (frame.ok[i]) { middle = middle + frame.p[i]; count++; }
                if (count) {                 // keep the remembered rotation, move to where the object is now
                    View seen;
                    look(key, small, seen);
                    V3 there;
                    for (size_t i = 0; i < seen.ok.size(); i += 3) if (seen.ok[i]) { there = there + key * seen.p[i]; sum++; }
                    if (sum > 0) key.t = key.t + middle * (1.f / count) - there * (1 / sum);
                }
                attempt(key, key, 14);
            }
        }
        info.overlap = best.overlap; info.error = best.error;
        if (!good(best) || !confirmed(best.pose, depth, f)) { lost++; return FusionLost; }
        motion = lost ? Pose() : best.pose * pose.inverse();
        motion.normalize();
        // A jump that no hand can make means a wrong match.
        float turn = std::acos(std::clamp((motion.r[0] + motion.r[4] + motion.r[8] - 1) / 2, -1.f, 1.f));
        if (turn > 0.35f || length(best.pose.t - pose.t) > (lost ? 0.3f : 0.06f)) { motion = Pose(); lost++; return FusionLost; }
        pose = best.pose;
        lost = 0;
        bool fresh = true;
        for (auto &k : keys) {
            float trace = 0;
            for (int i = 0; i < 9; i++) trace += k.r[i] * pose.r[i];
            if ((trace - 1) / 2 > std::cos(0.3f)) { fresh = false; break; }
        }
        if (fresh) keys.push_back(pose);
    }
    integrate(depth, object, facing, f);
    frames++;
    return FusionTracking;
}

FusionMesh *Fusion::extract() const {
    const int minWeight = 6;
    // Large objects: every second voxel, so that the result stays light enough for phones and games.
    for (int step = 1; step <= 4; step *= 2) {
        const int m = n / step;
        auto index = [&](int x, int y, int z) { return ((size_t)z * m + y) * m + x; };
        auto value = [&](int x, int y, int z, float &d) {
            const Voxel &v = at(x * step, y * step, z * step);
            d = v.distance / 32767.f;
            return v.weight >= minWeight;
        };
        std::vector<int> cell((size_t)m * m * m, -1);
        std::vector<V3> points;                  // in grid units
        for (int z = 0; z < m - 1; z++)
            for (int y = 0; y < m - 1; y++)
                for (int x = 0; x < m - 1; x++) {
                    float d[8]; int inside = 0; bool known = true;
                    for (int k = 0; k < 8 && known; k++) {
                        known = value(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2), d[k]);
                        inside += d[k] < 0;
                    }
                    if (!known || !inside || inside == 8) continue;
                    V3 sum; int count = 0;
                    for (int a = 0; a < 8; a++)
                        for (int bit = 1; bit < 8; bit <<= 1) {
                            int b = a | bit;
                            if (a & bit || (d[a] < 0) == (d[b] < 0)) continue;
                            float t = d[a] / (d[a] - d[b]);
                            V3 p{(float)(a & 1), (float)((a >> 1) & 1), (float)(a >> 2)}, q{(float)(b & 1), (float)((b >> 1) & 1), (float)(b >> 2)};
                            sum = sum + p + (q - p) * t; count++;
                        }
                    cell[index(x, y, z)] = (int)points.size();
                    points.push_back((V3{(float)x, (float)y, (float)z} + sum * (1.f / count)) * (float)step);
                }
        struct Quad { int v[4]; };
        std::vector<Quad> quads;
        for (int z = 1; z < m - 1; z++)
            for (int y = 1; y < m - 1; y++)
                for (int x = 1; x < m - 1; x++) {
                    float d0, d1;
                    if (!value(x, y, z, d0)) continue;
                    for (int axis = 0; axis < 3; axis++) {
                        if (!value(x + (axis == 0), y + (axis == 1), z + (axis == 2), d1) || (d0 < 0) == (d1 < 0)) continue;
                        int u[3] = {axis == 1, axis == 2, axis == 0}, w[3] = {axis == 2, axis == 0, axis == 1};
                        int q[4] = {cell[index(x - u[0] - w[0], y - u[1] - w[1], z - u[2] - w[2])], cell[index(x - w[0], y - w[1], z - w[2])],
                                    cell[index(x, y, z)], cell[index(x - u[0], y - u[1], z - u[2])]};
                        if (q[0] < 0 || q[1] < 0 || q[2] < 0 || q[3] < 0) continue;
                        if (d0 < 0) quads.push_back({{q[0], q[1], q[2], q[3]}});
                        else quads.push_back({{q[3], q[2], q[1], q[0]}});
                    }
                }
        if (quads.size() > 40000 && step < 4) continue;
        if (quads.size() < 100) return nullptr;

        // Only the largest piece: the rest is noise and scraps of the hand.
        std::vector<int> parent(points.size());
        for (size_t i = 0; i < parent.size(); i++) parent[i] = (int)i;
        auto root = [&](int i) { while (parent[i] != i) i = parent[i] = parent[parent[i]]; return i; };
        for (auto &q : quads) for (int k = 1; k < 4; k++) parent[root(q.v[k])] = root(q.v[0]);
        std::vector<int> size(points.size());
        for (auto &q : quads) size[root(q.v[0])]++;
        int main = (int)(std::max_element(size.begin(), size.end()) - size.begin());
        quads.erase(std::remove_if(quads.begin(), quads.end(), [&](const Quad &q) { return root(q.v[0]) != main; }), quads.end());

        // Taubin smoothing: removes sensor noise without shrinking the object.
        std::vector<V3> sum(points.size());
        std::vector<int> count(points.size());
        const std::vector<V3> original = points;
        for (int pass = 0; pass < 8; pass++) {
            std::fill(sum.begin(), sum.end(), V3{}); std::fill(count.begin(), count.end(), 0);
            for (auto &q : quads)
                for (int k = 0; k < 4; k++) {
                    int a = q.v[k], b = q.v[(k + 1) & 3];
                    sum[a] = sum[a] + points[b]; count[a]++;
                    sum[b] = sum[b] + points[a]; count[b]++;
                }
            float s = pass % 2 ? -0.53f : 0.5f;
            for (size_t i = 0; i < points.size(); i++)
                if (count[i]) points[i] = points[i] + (sum[i] * (1.f / count[i]) - points[i]) * s;
        }
        std::vector<V3> normals(points.size());
        for (auto &q : quads) {
            V3 face = cross(points[q.v[2]] - points[q.v[0]], points[q.v[3]] - points[q.v[1]]);
            for (int v : q.v) normals[v] = normals[v] + face;
        }

        // Every quad gets its own little square of the texture.
        const int texture = 2048, side = (int)std::ceil(std::sqrt((double)quads.size())), tile = texture / side;
        auto *out = (FusionMesh *)std::calloc(1, sizeof(FusionMesh));
        const size_t corners = quads.size() * 4;
        out->vertexCount = (int)corners;
        out->triangleCount = (int)quads.size() * 2;
        out->textureSize = texture;
        out->positions = (float *)std::malloc(corners * 12);
        out->normals = (float *)std::malloc(corners * 12);
        out->uvs = (float *)std::malloc(corners * 8);
        out->indices = (uint32_t *)std::malloc(quads.size() * 24);
        out->rgba = (uint8_t *)std::malloc((size_t)texture * texture * 4);
        std::memset(out->rgba, 255, (size_t)texture * texture * 4);
        // The camera has Y down and Z forward, 3D files have Y up and Z towards the viewer.
        parallel((int)quads.size(), [&](int i) {
            const Quad &q = quads[i];
            int tx = i % side * tile, ty = i / side * tile;
            for (int k = 0; k < 4; k++) {
                V3 g = points[q.v[k]], p = fromGrid(g.x, g.y, g.z), normal = unit(normals[q.v[k]]);
                float *to = out->positions + (i * 4 + k) * 3, *no = out->normals + (i * 4 + k) * 3, *uv = out->uvs + (i * 4 + k) * 2;
                to[0] = p.x; to[1] = -p.y; to[2] = -p.z;
                no[0] = normal.x; no[1] = -normal.y; no[2] = -normal.z;
                float a = k == 1 || k == 2, b = k >= 2;
                uv[0] = (tx + 1 + a * (tile - 2)) / texture;
                uv[1] = 1 - (ty + 1 + b * (tile - 2)) / texture;
            }
            uint32_t base = (uint32_t)i * 4, order[6] = {base, base + 1, base + 2, base, base + 2, base + 3};
            std::copy(order, order + 6, out->indices + (size_t)i * 6);
            for (int y = 0; y < tile; y++)
                for (int x = 0; x < tile; x++) {
                    float a = std::clamp((x - 0.5f) / (tile - 2), 0.f, 1.f), b = std::clamp((y - 0.5f) / (tile - 2), 0.f, 1.f), rgb[3];
                    auto mix = [&](const std::vector<V3> &v) {
                        return (v[q.v[0]] * (1 - a) + v[q.v[1]] * a) * (1 - b) + (v[q.v[3]] * (1 - a) + v[q.v[2]] * a) * b;
                    };
                    uint8_t *px = out->rgba + ((size_t)(ty + y) * texture + tx + x) * 4;
                    if (!color(mix(original), rgb)) rgb[0] = rgb[1] = rgb[2] = 128;
                    for (int k = 0; k < 3; k++) px[k] = (uint8_t)rgb[k];
                }
        });
        return out;
    }
    return nullptr;
}

extern "C" {

Fusion *fusion_create(FusionConfig config) { return new Fusion(config); }
void fusion_destroy(Fusion *f) { delete f; }

FusionStatus fusion_add(Fusion *f, const FusionFrame *frame) {
    std::lock_guard<std::mutex> hold(f->lock);
    return f->add(*frame);
}

int fusion_frames(const Fusion *f) { return f->frames; }
FusionInfo fusion_info(const Fusion *f) { return f->info; }

void fusion_pose(const Fusion *f, float out[12]) {
    for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 3; j++) out[i * 4 + j] = f->pose.r[i * 3 + j];
        out[i * 4 + 3] = (&f->pose.t.x)[i];
    }
}

void fusion_render(Fusion *f, int width, int height, uint8_t *rgba) {
    std::lock_guard<std::mutex> hold(f->lock);
    std::memset(rgba, 0, (size_t)width * height * 4);
    if (!f->frames) return;
    float sx = (float)width / f->camera.w, sy = (float)height / f->camera.h;
    Camera cam{f->camera.fx * sx, f->camera.fy * sy, (f->camera.cx + 0.5f) * sx - 0.5f, (f->camera.cy + 0.5f) * sy - 0.5f, width, height};
    View v;
    f->look(f->pose, cam, v);
    parallel(height, [&](int y) {
        for (int x = 0; x < width; x++) {
            int i = y * width + x;
            if (!v.ok[i]) continue;
            // Headlight shading shows the shape that is being built, colour alone hides it.
            float shade = 0.35f + 0.65f * std::max(0.f, -f->pose.turn(v.n[i]).z);
            for (int k = 0; k < 3; k++) rgba[i * 4 + k] = (uint8_t)((60 + v.rgb[i * 3 + k] * 0.76f) * shade);
            rgba[i * 4 + 3] = 255;
        }
    });
}

FusionMesh *fusion_extract(Fusion *f) {
    std::lock_guard<std::mutex> hold(f->lock);
    return f->extract();
}

void fusion_mesh_free(FusionMesh *m) {
    if (!m) return;
    std::free(m->positions); std::free(m->normals); std::free(m->uvs); std::free(m->indices); std::free(m->rgba);
    std::free(m);
}

}
