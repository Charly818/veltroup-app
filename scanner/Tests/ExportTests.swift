import XCTest
import simd
@testable import Scanner

/// The fixture is a 0.20 × 0.10 × 0.05 m box whose geometry sits under a transformed parent.
/// Every quarter of every face has its own colour (see scripts/make_fixture.py).
final class ExportTests: XCTestCase {
    private var fixture: URL { Bundle(for: Self.self).url(forResource: "box", withExtension: "usdz")! }
    private var fixtureInCentimetres: URL { Bundle(for: Self.self).url(forResource: "box_cm", withExtension: "usdz")! }
    private let size = SIMD3<Float>(0.20, 0.10, 0.05)

    private func assertSize(_ a: SIMD3<Float>, _ b: SIMD3<Float>, line: UInt = #line) {
        XCTAssertLessThan(simd_distance(a, b), 1e-4, "\(a) vs \(b)", line: line)
    }

    func testLoadsGeometryAndTextures() throws {
        let mesh = try USDZLoader.load(fixture)
        assertSize(mesh.size, size)
        XCTAssertEqual(mesh.triangleCount, 48)
        let part = try XCTUnwrap(mesh.parts.first)
        XCTAssertEqual(part.uvs.count, part.positions.count)
        // Byte for byte the files inside the USDZ, not re-encoded copies.
        let files = try ZipArchive.read(Data(contentsOf: fixture))
        func file(_ name: String) -> Data? { files.first { $0.key.hasSuffix(name) }?.value }
        XCTAssertEqual(part.baseColor?.data, file("baked_mesh_tex0.png"))
        XCTAssertEqual(part.normalMap?.data, file("baked_mesh_norm0.png"))
        XCTAssertEqual(part.occlusion?.data, file("baked_mesh_ao0.png"))
        XCTAssertNotNil(part.baseColor)
    }

    func testRealSizeCorrectsUnits() throws {
        assertSize(try USDZLoader.load(fixtureInCentimetres, realSize: size).size, size)
    }

    func testSTLIsInMillimetresOnTheBed() throws {
        let data = STLWriter.data(try USDZLoader.load(fixture))
        XCTAssertEqual(data.count, 84 + 48 * 50)
        var lo = SIMD3<Float>(repeating: .infinity), hi = -lo
        data.withUnsafeBytes { raw in
            for t in 0..<48 {
                for v in 1...3 {
                    let at = 84 + t * 50 + v * 12
                    let p = SIMD3((0..<3).map { raw.loadUnaligned(fromByteOffset: at + $0 * 4, as: Float.self) })
                    lo = simd_min(lo, p); hi = simd_max(hi, p)
                }
            }
        }
        XCTAssertLessThan(simd_distance(hi - lo, SIMD3(200, 50, 100)), 0.1)
        XCTAssertEqual(lo.z, 0, accuracy: 1e-3)
    }

    func testZipRoundTrip() throws {
        let files = [("a.txt", Data("hello".utf8)), ("тека/б.bin", Data([0, 1, 2]))]
        let back = try ZipArchive.read(ZipArchive.write(files.map { (name: $0.0, data: $0.1) }))
        XCTAssertEqual(back, Dictionary(uniqueKeysWithValues: files))
        XCTAssertThrowsError(try ZipArchive.read(Data("nope".utf8)))
    }

    func testSafeNames() {
        XCTAssertEqual(ModelExporter.safeName("Чашка 1/2: синя"), "Чашка 1-2- синя")
        XCTAssertEqual(ModelExporter.safeName(" .. "), "model")
    }

    /// Leaves all four files in EXPORT_DIR, where scripts/check_exports.py opens them with other software.
    func testExportsEveryFormat() throws {
        for format in ExportFormat.allCases {
            let file = try ModelExporter.export(usdz: fixture, as: format, name: "box", realSize: size)
            XCTAssertEqual(file.pathExtension, format.fileExtension)
            if let folder = ProcessInfo.processInfo.environment["EXPORT_DIR"] {
                let target = URL(fileURLWithPath: folder).appendingPathComponent(file.lastPathComponent)
                try? FileManager.default.removeItem(at: target)
                try FileManager.default.copyItem(at: file, to: target)
            }
        }
    }

    /// A tilted egg with a stripe pattern, turned in front of a simulated sensor.
    func testHandheldFusionMakesAModel() throws {
        let width = 320, height = 240, focal: Float = 300
        let radii = SIMD3<Float>(0.05, 0.035, 0.03)
        let fusion = fusion_create(DepthSensor.face.fusion)!
        defer { fusion_destroy(fusion) }
        var depth = [Float](repeating: 0, count: width * height), color = [UInt8](repeating: 0, count: width * height * 4)
        for step in 0..<80 {
            let turn = simd_quatf(angle: Float(step) * 2 * .pi / 72, axis: simd_normalize(SIMD3(1, 0.3, 0)))
            for y in 0..<height {
                for x in 0..<width {
                    // Ray against the ellipsoid in its own coordinates, scaled to a unit sphere.
                    let ray = SIMD3((Float(x) - 159.5) / focal, (Float(y) - 119.5) / focal, 1)
                    let o = turn.inverse.act(SIMD3(0, 0, -0.3)) / radii, d = turn.inverse.act(ray) / radii
                    let a = simd_dot(d, d), b = simd_dot(o, d), root = b * b - a * (simd_dot(o, o) - 1), i = y * width + x
                    guard root > 0 else { depth[i] = 0.8; color[i * 4] = 20; color[i * 4 + 1] = 20; color[i * 4 + 2] = 20; continue }
                    depth[i] = (-b - root.squareRoot()) / a
                    let p = (o + d * depth[i]) * radii
                    color[i * 4] = UInt8(130 + 60 * sin(p.x * 150)); color[i * 4 + 1] = UInt8(130 + 60 * sin(p.y * 170 + 1))
                    color[i * 4 + 2] = UInt8(130 + 60 * sin(p.z * 190 + p.x * 90))
                }
            }
            let status = depth.withUnsafeBufferPointer { depth in
                color.withUnsafeBufferPointer { color in
                    var frame = FusionFrame(depth: depth.baseAddress, width: 320, height: 240, fx: focal, fy: focal, cx: 159.5, cy: 119.5,
                                            bgra: color.baseAddress, colorWidth: 320, colorHeight: 240, colorStride: 1280, exclude: nil)
                    return fusion_add(fusion, &frame)
                }
            }
            XCTAssertEqual(status, FusionTracking, "frame \(step)")
        }
        let mesh = try XCTUnwrap(fusion_extract(fusion))
        defer { fusion_mesh_free(mesh) }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("handheld.usdz")
        try USDZWriter.data(mesh.pointee).write(to: file)

        let loaded = try USDZLoader.load(file)
        XCTAssertEqual(loaded.triangleCount, Int(mesh.pointee.triangleCount))
        XCTAssertNotNil(loaded.parts.first?.baseColor)
        XCTAssertEqual(loaded.parts.first?.uvs.isEmpty, false)
        let sorted = [loaded.size.x, loaded.size.y, loaded.size.z].sorted()
        // The sensor's X becomes the model's vertical.
        XCTAssertEqual(loaded.size.y, 0.10, accuracy: 0.003)
        XCTAssertEqual(sorted[0], 0.06, accuracy: 0.004)
        if let folder = ProcessInfo.processInfo.environment["EXPORT_DIR"] {
            for format in ExportFormat.allCases {
                let out = try ModelExporter.export(usdz: file, as: format, name: "handheld", realSize: nil)
                let target = URL(fileURLWithPath: folder).appendingPathComponent(out.lastPathComponent)
                try? FileManager.default.removeItem(at: target)
                try FileManager.default.copyItem(at: out, to: target)
            }
        }
    }
}
