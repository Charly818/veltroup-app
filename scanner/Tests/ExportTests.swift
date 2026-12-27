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
}
