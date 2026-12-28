#!/usr/bin/env python3
"""Runs a sensor recording from the app through the fusion code and says what happened to every frame.

  g++ -O3 -march=native -std=c++17 -shared -fPIC -I Fusion Fusion/Fusion.cpp -o /tmp/libfusion.so
  python3 scripts/replay.py recording.scan3d /tmp/libfusion.so [folder for pictures]
"""
import ctypes as C, json, os, struct, sys, zlib
import numpy as np

I, F, PTR = C.c_int, C.c_float, C.c_void_p
class Config(C.Structure): _fields_ = [("resolution", I), ("side", F), ("truncation", F), ("minDepth", F), ("maxDepth", F)]
class Frame(C.Structure):
    _fields_ = [("depth", PTR), ("width", I), ("height", I), ("fx", F), ("fy", F), ("cx", F), ("cy", F), ("bgra", PTR),
                ("colorWidth", I), ("colorHeight", I), ("colorStride", I), ("exclude", PTR)]
class Info(C.Structure): _fields_ = [(n, F) for n in ("distance", "covered", "known", "overlap", "error")]

# The same numbers as DepthSensor.fusion in the app.
CONFIGS = {"lidar": Config(128, 0.36, 0.015, 0.15, 0.55), "face": Config(176, 0.28, 0.006, 0.12, 0.6)}


def frames(path):
    data = open(path, "rb").read()
    assert data[:8] == b"SCAN3D1\n", "not a recording"
    at = 8
    def part():
        nonlocal at
        size = struct.unpack_from("<I", data, at)[0]
        at += 4 + size
        return data[at - size:at]
    while at < len(data):
        head = json.loads(part())
        raw = zlib.decompress(part(), -15)
        w, h = head["width"], head["height"]
        depth = np.frombuffer(raw, "<u2", w * h).reshape(h, w).astype(np.float32) / 1e4
        at2 = w * h * 2
        mask = np.frombuffer(raw, np.uint8, w * h, at2).reshape(h, w) if head["mask"] else None
        at2 += w * h if head["mask"] else 0
        bgr = np.frombuffer(raw, np.uint8, (w // 2) * (h // 2) * 3, at2).reshape(h // 2, w // 2, 3)
        yield head, depth, mask, np.dstack([bgr, np.full(bgr.shape[:2], 255, np.uint8)])


def main():
    lib = C.CDLL(sys.argv[2])
    out = sys.argv[3] if len(sys.argv) > 3 else None
    lib.fusion_create.restype, lib.fusion_create.argtypes = PTR, [Config]
    lib.fusion_add.argtypes, lib.fusion_frames.argtypes, lib.fusion_info.argtypes = [PTR, C.POINTER(Frame)], [PTR], [PTR]
    lib.fusion_info.restype = Info
    lib.fusion_render.argtypes = [PTR, I, I, PTR]
    fusion, names, ok, total = None, ["waiting", "tracking", "lost"], 0, 0
    for n, (head, depth, mask, color) in enumerate(frames(sys.argv[1])):
        fusion = fusion or lib.fusion_create(CONFIGS[head["sensor"]])
        color = np.ascontiguousarray(color)
        frame = Frame(depth.ctypes.data, head["width"], head["height"], head["fx"], head["fy"], head["cx"], head["cy"], color.ctypes.data,
                      color.shape[1], color.shape[0], color.shape[1] * 4, mask.ctypes.data if mask is not None else None)
        status, info = lib.fusion_add(fusion, C.byref(frame)), lib.fusion_info(fusion)
        ok += status == 1; total += 1
        print(f"{n:4} phone {names[head['status']]:8} {head['milliseconds']:4.0f} ms | here {names[status]:8} "
              f"{info.distance * 100:5.1f} cm, no depth {np.mean(depth == 0):4.0%}, hand {0 if mask is None else np.mean(mask > 0):4.0%}, "
              f"overlap {info.overlap:4.0%}, error {info.error * 1000:4.1f} mm")
        if out and n % 10 == 0:
            from PIL import Image
            os.makedirs(out, exist_ok=True)
            w, h = color.shape[1], color.shape[0]
            model = np.zeros((h, w, 4), np.uint8)
            lib.fusion_render(fusion, w, h, model.ctypes.data)
            near = np.clip((0.9 - depth[::2, ::2]) / 0.8, 0, 1) * 255 * (depth[::2, ::2] > 0)
            near = np.dstack([near.astype(np.uint8)] * 3)
            if mask is not None: near[mask[::2, ::2] > 0] = (200, 60, 60)
            Image.fromarray(np.hstack([color[:, :, 2::-1], near, model[:, :, :3]])).save(f"{out}/{n:03}.png")
    print(f"{ok} of {total} frames tracked")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
