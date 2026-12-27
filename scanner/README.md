# 3D Scan (working title)

iPhone app: walk around an object, get a 3D model built on the phone, export it as GLB, USDZ, OBJ or STL.

- Needs an iPhone Pro with LiDAR (12 Pro or newer) and iOS 18. Scanning uses Apple Object Capture (RealityKit);
  on iOS it only makes the `reduced` detail level: up to 50k triangles, 2048 px textures.
- `Core/` reads the USDZ and writes the other formats, `App/` is the interface.
- GLB, USDZ and OBJ are in metres, Y up. STL is in millimetres, Z up, standing on the bed.
- The Xcode project is generated: `brew install xcodegen && xcodegen`.
- CI: `.github/workflows/scanner-ci.yml` tests, checks the exports with trimesh and the glTF validator, takes screenshots.
- The simulator has no Object Capture: scanning can only be tried on a real iPhone.
