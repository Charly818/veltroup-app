import Foundation
import simd

struct TextureImage {
    enum Kind { case png, jpeg }
    let data: Data
    let kind: Kind

    /// Only the two formats every 3D program (and glTF) understands.
    init?(_ data: Data) {
        if data.starts(with: [0x89, 0x50, 0x4E, 0x47]) { kind = .png }
        else if data.starts(with: [0xFF, 0xD8, 0xFF]) { kind = .jpeg }
        else { return nil }
        self.data = data
    }

    var fileExtension: String { kind == .png ? "png" : "jpg" }
    var mimeType: String { kind == .png ? "image/png" : "image/jpeg" }
}

/// One textured piece of the model. Metres, Y up, right-handed; V of the texture
/// coordinates grows upwards (USD and OBJ convention).
struct MeshPart {
    var positions: [SIMD3<Float>]
    var normals: [SIMD3<Float>]
    var uvs: [SIMD2<Float>]        // empty when the part has no texture coordinates
    var indices: [UInt32]          // triangles
    var baseColor: TextureImage?
    var normalMap: TextureImage?
    var occlusion: TextureImage?
}

struct ScanMesh {
    var parts: [MeshPart]

    var triangleCount: Int { parts.reduce(0) { $0 + $1.indices.count / 3 } }

    var bounds: (min: SIMD3<Float>, max: SIMD3<Float>) {
        var lo = SIMD3<Float>(repeating: .infinity), hi = SIMD3<Float>(repeating: -.infinity)
        for part in parts {
            for p in part.positions { lo = simd_min(lo, p); hi = simd_max(hi, p) }
        }
        return (lo, hi)
    }

    var size: SIMD3<Float> { bounds.max - bounds.min }

    mutating func scale(by factor: Float) {
        for i in parts.indices { parts[i].positions = parts[i].positions.map { $0 * factor } }
    }
}
