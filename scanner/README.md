# 3D Scan (working title)

iPhone app: walk around an object, get a 3D model built on the phone, export it as GLB, USDZ, OBJ or STL.

- Needs an iPhone Pro with LiDAR (12 Pro or newer) and iOS 18. Scanning uses Apple Object Capture (RealityKit);
  on iOS it only makes the `reduced` detail level: up to 50k triangles, 2048 px textures.
- Two ways to scan: walk around (Object Capture, photos + LiDAR) and turn the object in the hand (`Fusion/`: live
  depth fusion from the LiDAR or the Face ID camera, no photos).
- `scripts/fusion_sim.cpp` runs the same fusion code on a simulated sensor. 12 cm toy: Face ID camera 0.3 mm,
  LiDAR 3 mm mean error; an 8 cm one keeps getting lost with LiDAR. Real sensors are worse: published LiDAR error is about 1 cm, objects under 5-10 cm are lost.
- `Core/` reads the USDZ and writes the other formats, `App/` is the interface.
- GLB, USDZ and OBJ are in metres, Y up. STL is in millimetres, Z up, standing on the bed.
- The Xcode project is generated: `brew install xcodegen && xcodegen`.
- CI: `.github/workflows/scanner-ci.yml` tests, checks the exports with trimesh and the glTF validator, takes screenshots.
- The simulator has no Object Capture: scanning can only be tried on a real iPhone.
