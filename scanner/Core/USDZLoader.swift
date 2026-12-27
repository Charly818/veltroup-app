import CoreGraphics
import Foundation
import ImageIO
import ModelIO
import UniformTypeIdentifiers
import simd

/// Reads geometry and textures out of the USDZ that Object Capture produces.
enum USDZLoader {
    enum Failure: Error { case empty }

    /// - Parameter realSize: size in metres as RealityKit sees the model. Model I/O ignores the
    ///   file's `metersPerUnit`, so this is what keeps exported dimensions true.
    static func load(_ url: URL, realSize: SIMD3<Float>? = nil) throws -> ScanMesh {
        var error: NSError?
        let asset = MDLAsset(url: url, vertexDescriptor: nil, bufferAllocator: nil,
                             preserveTopology: false, error: &error)
        if let error { throw error }
        asset.loadTextures()
        let files = (try? ZipArchive.read(Data(contentsOf: url))) ?? [:]

        var parts: [MeshPart] = []
        for case let mesh as MDLMesh in asset.childObjects(of: MDLMesh.self) {
            parts += self.parts(of: mesh, files: files)
        }
        parts.removeAll { $0.indices.isEmpty }
        guard !parts.isEmpty else { throw Failure.empty }

        var result = ScanMesh(parts: parts)
        if let real = realSize?.max(), real > 0 {
            let own = result.size.max()
            if own > 0, abs(real / own - 1) > 0.02 { result.scale(by: real / own) }
        }
        return result
    }

    private static func parts(of mesh: MDLMesh, files: [String: Data]) -> [MeshPart] {
        if mesh.vertexAttributeData(forAttributeNamed: MDLVertexAttributeNormal) == nil {
            mesh.addNormals(withAttributeNamed: MDLVertexAttributeNormal, creaseThreshold: 0.5)
        }
        let transform = MDLTransform.globalTransform(with: mesh, atTime: 0)
        let normalMatrix = simd_float3x3(columns: (
            SIMD3(transform.columns.0.x, transform.columns.0.y, transform.columns.0.z),
            SIMD3(transform.columns.1.x, transform.columns.1.y, transform.columns.1.z),
            SIMD3(transform.columns.2.x, transform.columns.2.y, transform.columns.2.z)
        )).inverse.transpose

        let positions = floats(mesh, MDLVertexAttributePosition, .float3, 3).map {
            let p = transform * SIMD4($0[0], $0[1], $0[2], 1)
            return SIMD3(p.x, p.y, p.z)
        }
        let normals: [SIMD3<Float>] = floats(mesh, MDLVertexAttributeNormal, .float3, 3).map {
            let n = normalMatrix * SIMD3($0[0], $0[1], $0[2])
            let length = simd_length(n)
            return length > 0 ? n / length : SIMD3(0, 1, 0)
        }
        let uvs = floats(mesh, MDLVertexAttributeTextureCoordinate, .float2, 2).map { SIMD2($0[0], $0[1]) }

        return (mesh.submeshes ?? []).compactMap { item in
            guard let submesh = item as? MDLSubmesh, submesh.geometryType == .triangles else { return nil }
            let buffer = submesh.indexBuffer(asIndexType: .uInt32)
            var indices = [UInt32](repeating: 0, count: submesh.indexCount)
            let map = buffer.map()
            indices.withUnsafeMutableBytes { $0.copyMemory(from: UnsafeRawBufferPointer(start: map.bytes, count: $0.count)) }
            guard indices.allSatisfy({ Int($0) < positions.count }) else { return nil }
            return compact(MeshPart(
                positions: positions, normals: normals, uvs: uvs, indices: indices,
                baseColor: texture(submesh.material, .baseColor, hints: ["tex", "diffuse", "color"], files),
                normalMap: texture(submesh.material, .tangentSpaceNormal, hints: ["norm"], files),
                occlusion: texture(submesh.material, .ambientOcclusion, hints: ["ao", "occlusion"], files)))
        }
    }

    private static func floats(_ mesh: MDLMesh, _ name: String, _ format: MDLVertexFormat, _ width: Int) -> [[Float]] {
        guard let data = mesh.vertexAttributeData(forAttributeNamed: name, as: format) else { return [] }
        return (0..<mesh.vertexCount).map { i in
            let p = data.dataStart.advanced(by: i * data.stride)
            return (0..<width).map { p.loadUnaligned(fromByteOffset: $0 * 4, as: Float.self) }
        }
    }

    /// Submeshes share the vertex list; keep only what this one uses.
    private static func compact(_ part: MeshPart) -> MeshPart {
        var remap: [UInt32: UInt32] = [:]
        var order: [Int] = []
        let indices = part.indices.map { old -> UInt32 in
            if let new = remap[old] { return new }
            let new = UInt32(order.count)
            remap[old] = new
            order.append(Int(old))
            return new
        }
        var out = part
        out.indices = indices
        out.positions = order.map { part.positions[$0] }
        out.normals = part.normals.count == part.positions.count
            ? order.map { part.normals[$0] } : order.map { _ in SIMD3(0, 1, 0) }
        out.uvs = part.uvs.count == part.positions.count ? order.map { part.uvs[$0] } : []
        return out
    }

    private static func texture(_ material: MDLMaterial?, _ semantic: MDLMaterialSemantic,
                                hints: [String], _ files: [String: Data]) -> TextureImage? {
        let images = files.compactMapValues(TextureImage.init)
        guard let property = material?.property(with: semantic), property.type != .none else { return nil }

        // The exact file the material points to, e.g. "model.usdz[0/baked_mesh_tex0.png]".
        for reference in [property.stringValue, property.urlValue?.absoluteString].compactMap({ $0 }) {
            let name = (reference.removingPercentEncoding ?? reference)
                .trimmingCharacters(in: CharacterSet(charactersIn: "[]")).split(separator: "/").last.map(String.init)
            if let name, let hit = images.first(where: { ($0.key as NSString).lastPathComponent == name }) {
                return hit.value
            }
        }
        guard let mdl = property.textureSamplerValue?.texture else { return nil }
        let named = images.filter { file in
            hints.contains { (file.key as NSString).lastPathComponent.lowercased().contains($0) }
        }
        if named.count == 1 { return named.first?.value }
        return mdl.imageFromTexture().flatMap { png($0.takeUnretainedValue()) }
    }

    private static func png(_ image: CGImage) -> TextureImage? {
        let data = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
        else { return nil }
        CGImageDestinationAddImage(destination, image, nil)
        return CGImageDestinationFinalize(destination) ? TextureImage(data as Data) : nil
    }
}
