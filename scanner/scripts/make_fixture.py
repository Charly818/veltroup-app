"""Makes the test models: a coloured box packed the way Object Capture packs its USDZ.

    pip install usd-core pillow && python make_fixture.py ../Tests/Fixtures
"""
import io, json, os, sys, tempfile
from PIL import Image
from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, UsdUtils

out = os.path.abspath(sys.argv[1])
SIZE = (0.20, 0.10, 0.05)
# origin, u edge, v edge of every face of the unit cube, counter-clockwise from outside
FACES = [((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((1, 0, 0), (-1, 0, 0), (0, 1, 0)),
         ((1, 0, 1), (0, 0, -1), (0, 1, 0)), ((0, 0, 0), (0, 0, 1), (0, 1, 0)),
         ((0, 1, 1), (1, 0, 0), (0, 0, -1)), ((0, 0, 0), (1, 0, 0), (0, 0, 1))]


def color(face, q):
    return (40 + face * 40, 40 + q * 60, 255 - face * 30)


def build(name, unit):
    tmp = tempfile.mkdtemp()
    # atlas: 6 columns x 1 row of faces, each split into 2x2 colour quarters
    tex = Image.new("RGB", (768, 128))
    points, uvs, normals, colors = [], [], [], []
    for f, (o, u, v) in enumerate(FACES):
        o, u, v = Gf.Vec3f(*o), Gf.Vec3f(*u), Gf.Vec3f(*v)
        n = Gf.Cross(u, v)
        for q in range(4):
            i, j = q % 2, q // 2
            x0, y0 = f * 128 + i * 64, 128 - (j + 1) * 64      # v grows upwards
            tex.paste(color(f, q), (x0, y0, x0 + 64, y0 + 64))
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            for tri in ((0, 1, 2), (0, 2, 3)):
                centre = Gf.Vec3f(0)
                for k in tri:
                    p = o + u * (c[k][0] / 2) + v * (c[k][1] / 2) - Gf.Vec3f(.5)
                    p = Gf.Vec3f(*(p[a] * SIZE[a] for a in range(3)))
                    centre += p / 3
                    points.append(p); normals.append(n)
                    uvs.append(Gf.Vec2f((f + c[k][0] / 2) / 6, c[k][1] / 2))
                colors.append({"at": [round(a, 6) for a in centre], "rgb": color(f, q)})
    tex.save(f"{tmp}/baked_mesh_tex0.png")
    Image.new("RGB", (64, 64), (128, 128, 255)).save(f"{tmp}/baked_mesh_norm0.png")
    Image.new("RGB", (64, 64), (255, 255, 255)).save(f"{tmp}/baked_mesh_ao0.png")

    stage = Usd.Stage.CreateNew(f"{tmp}/baked_mesh.usdc")
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(stage, unit)
    root = UsdGeom.Xform.Define(stage, "/baked_mesh")
    stage.SetDefaultPrim(root.GetPrim())
    # points are stored doubled and shifted, the parent transform undoes it
    root.AddTranslateOp().Set(Gf.Vec3d(-1 / unit, 0, 0))
    root.AddScaleOp().Set(Gf.Vec3f(0.5 / unit))
    mesh = UsdGeom.Mesh.Define(stage, "/baked_mesh/Mesh")
    mesh.CreatePointsAttr([p * 2 + Gf.Vec3f(2, 0, 0) for p in points])
    mesh.CreateFaceVertexCountsAttr([3] * (len(points) // 3))
    mesh.CreateFaceVertexIndicesAttr(list(range(len(points))))
    mesh.CreateNormalsAttr(normals)
    mesh.SetNormalsInterpolation("vertex")
    mesh.CreateSubdivisionSchemeAttr("none")
    UsdGeom.PrimvarsAPI(mesh).CreatePrimvar("st", Sdf.ValueTypeNames.TexCoord2fArray, "vertex").Set(uvs)

    mat = UsdShade.Material.Define(stage, "/baked_mesh/Materials/baked")
    pbr = UsdShade.Shader.Define(stage, "/baked_mesh/Materials/baked/pbr")
    pbr.CreateIdAttr("UsdPreviewSurface")
    pbr.CreateInput("roughness", Sdf.ValueTypeNames.Float).Set(0.9)
    st = UsdShade.Shader.Define(stage, "/baked_mesh/Materials/baked/st")
    st.CreateIdAttr("UsdPrimvarReader_float2")
    st.CreateInput("varname", Sdf.ValueTypeNames.String).Set("st")
    st.CreateOutput("result", Sdf.ValueTypeNames.Float2)
    for file, slot, output, kind in (("tex0", "diffuseColor", "rgb", "Color3f"),
                                     ("norm0", "normal", "rgb", "Normal3f"), ("ao0", "occlusion", "r", "Float")):
        s = UsdShade.Shader.Define(stage, f"/baked_mesh/Materials/baked/{file}")
        s.CreateIdAttr("UsdUVTexture")
        s.CreateInput("file", Sdf.ValueTypeNames.Asset).Set(f"baked_mesh_{file}.png")
        s.CreateInput("st", Sdf.ValueTypeNames.Float2).ConnectToSource(st.ConnectableAPI(), "result")
        if slot == "normal":
            s.CreateInput("scale", Sdf.ValueTypeNames.Float4).Set(Gf.Vec4f(2, 2, 2, 1))
            s.CreateInput("bias", Sdf.ValueTypeNames.Float4).Set(Gf.Vec4f(-1, -1, -1, 0))
        t = getattr(Sdf.ValueTypeNames, "Float" if output == "r" else "Float3")
        s.CreateOutput(output, t)
        pbr.CreateInput(slot, getattr(Sdf.ValueTypeNames, kind)).ConnectToSource(s.ConnectableAPI(), output)
    pbr.CreateOutput("surface", Sdf.ValueTypeNames.Token)
    mat.CreateSurfaceOutput().ConnectToSource(pbr.ConnectableAPI(), "surface")
    UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(mat)
    stage.Save()
    assert UsdUtils.CreateNewUsdzPackage(Sdf.AssetPath(f"{tmp}/baked_mesh.usdc"), f"{out}/{name}.usdz")
    return colors


colors = build("box", 1.0)
build("box_cm", 0.01)
json.dump(colors, open(f"{out}/box_colors.json", "w"))
