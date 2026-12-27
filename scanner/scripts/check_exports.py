"""Opens the exported files with independent software and checks size and texture placement.

    pip install trimesh pillow numpy scipy && python check_exports.py <export dir> <box_colors.json>
"""
import json, os, sys, tempfile, zipfile
import numpy as np
import trimesh

folder, colors = sys.argv[1], json.load(open(sys.argv[2]))
at = np.array([c["at"] for c in colors])
rgb = np.array([c["rgb"] for c in colors])


def check_textured(name, mesh, image):
    np.testing.assert_allclose(mesh.extents, [0.20, 0.10, 0.05], atol=1e-4)
    assert mesh.is_winding_consistent and mesh.volume > 0, f"{name}: faces are inside out"
    image = np.asarray(image.convert("RGB"))
    h, w = image.shape[:2]
    for centre, uv, normal in zip(mesh.triangles_center, mesh.visual.uv[mesh.faces].mean(1), mesh.face_normals):
        want = np.linalg.norm(at - centre, axis=1).argmin()
        got = image[int((1 - uv[1]) * h), int(uv[0] * w)]
        assert np.abs(got.astype(int) - rgb[want]).max() <= 2, f"{name}: {centre} is {got}, expected {rgb[want]}"
        assert np.dot(normal, centre / np.array([0.1, 0.05, 0.025])) > 0
    assert len(mesh.faces) == 48
    print(name, "ok")


glb = trimesh.load(f"{folder}/box.glb", force="mesh", process=False)
material = glb.visual.material
assert material.normalTexture is not None and material.occlusionTexture is not None
check_textured("GLB", glb, material.baseColorTexture)

with tempfile.TemporaryDirectory() as tmp:
    zipfile.ZipFile(f"{folder}/box.zip").extractall(tmp)
    assert {"model.obj", "model.mtl", "color0.png", "normal0.png", "occlusion0.png"} == set(os.listdir(tmp))
    obj = trimesh.load(f"{tmp}/model.obj", force="mesh", process=False)
    check_textured("OBJ", obj, obj.visual.material.image)

stl = trimesh.load(f"{folder}/box.stl")
np.testing.assert_allclose(stl.extents, [200, 50, 100], atol=0.1)
assert stl.is_watertight and abs(stl.volume - 1e6) < 1e3
print("STL ok")
