import Foundation
import simd

enum ExportFormat: String, CaseIterable, Identifiable {
    case glb, usdz, obj, stl
    var id: String { rawValue }
    var title: String { rawValue.uppercased() }
    /// OBJ is three or more files, so it travels as one archive.
    var fileExtension: String { self == .obj ? "zip" : rawValue }
}

enum ModelExporter {
    /// Writes the model next to nothing else in a fresh temporary folder and returns the file.
    static func export(usdz: URL, as format: ExportFormat, name: String, realSize: SIMD3<Float>?) throws -> URL {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("export-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let base = safeName(name)
        let target = folder.appendingPathComponent(base).appendingPathExtension(format.fileExtension)
        switch format {
        case .usdz:
            try FileManager.default.copyItem(at: usdz, to: target)
        case .glb:
            try GLBWriter.data(USDZLoader.load(usdz, realSize: realSize)).write(to: target)
        case .obj:
            try ZipArchive.write(OBJWriter.files(USDZLoader.load(usdz, realSize: realSize))).write(to: target)
        case .stl:
            try STLWriter.data(USDZLoader.load(usdz, realSize: realSize)).write(to: target)
        }
        return target
    }

    static func safeName(_ name: String) -> String {
        let cleaned = name.components(separatedBy: CharacterSet(charactersIn: "/\\:*?\"<>|\n\r")).joined(separator: "-")
            .trimmingCharacters(in: CharacterSet(charactersIn: " ."))
        return cleaned.isEmpty ? "model" : String(cleaned.prefix(80))
    }
}

/// Binary glTF 2.0: metres, Y up, textures inside the file.
enum GLBWriter {
    static func data(_ mesh: ScanMesh) throws -> Data {
        var bin = Data()
        var views: [[String: Any]] = [], accessors: [[String: Any]] = []
        var images: [[String: Any]] = [], materials: [[String: Any]] = [], primitives: [[String: Any]] = []

        func addView(_ data: Data, target: Int? = nil) -> Int {
            while bin.count % 4 != 0 { bin.append(0) }
            var view: [String: Any] = ["buffer": 0, "byteOffset": bin.count, "byteLength": data.count]
            if let target { view["target"] = target }
            bin.append(data)
            views.append(view)
            return views.count - 1
        }
        func addAccessor(_ data: Data, count: Int, component: Int, type: String, target: Int,
                         extra: [String: Any] = [:]) -> Int {
            accessors.append(["bufferView": addView(data, target: target), "componentType": component,
                              "count": count, "type": type].merging(extra) { $1 })
            return accessors.count - 1
        }
        func addTexture(_ image: TextureImage) -> [String: Any] {
            images.append(["bufferView": addView(image.data), "mimeType": image.mimeType])
            return ["index": images.count - 1]
        }

        for part in mesh.parts {
            var positions = Data(), normals = Data(), uvs = Data(), indices = Data()
            var lo = SIMD3<Float>(repeating: .infinity), hi = -lo
            for p in part.positions {
                positions.append(le: p.x); positions.append(le: p.y); positions.append(le: p.z)
                lo = simd_min(lo, p); hi = simd_max(hi, p)
            }
            for n in part.normals { normals.append(le: n.x); normals.append(le: n.y); normals.append(le: n.z) }
            // glTF counts V from the top of the image.
            for t in part.uvs { uvs.append(le: t.x); uvs.append(le: 1 - t.y) }
            for i in part.indices { indices.append(le: i) }

            var attributes: [String: Any] = [
                "POSITION": addAccessor(positions, count: part.positions.count, component: 5126, type: "VEC3", target: 34962,
                                        extra: ["min": [Double(lo.x), Double(lo.y), Double(lo.z)],
                                                "max": [Double(hi.x), Double(hi.y), Double(hi.z)]]),
                "NORMAL": addAccessor(normals, count: part.normals.count, component: 5126, type: "VEC3", target: 34962),
            ]
            var pbr: [String: Any] = ["metallicFactor": 0, "roughnessFactor": 0.9]
            var material: [String: Any] = [:]
            if !part.uvs.isEmpty {
                attributes["TEXCOORD_0"] = addAccessor(uvs, count: part.uvs.count, component: 5126, type: "VEC2", target: 34962)
                if let image = part.baseColor { pbr["baseColorTexture"] = addTexture(image) }
                if let image = part.normalMap { material["normalTexture"] = addTexture(image) }
                if let image = part.occlusion { material["occlusionTexture"] = addTexture(image) }
            }
            material["pbrMetallicRoughness"] = pbr
            materials.append(material)
            primitives.append([
                "attributes": attributes,
                "indices": addAccessor(indices, count: part.indices.count, component: 5125, type: "SCALAR", target: 34963),
                "material": materials.count - 1,
            ])
        }
        while bin.count % 4 != 0 { bin.append(0) }

        var root: [String: Any] = [
            "asset": ["version": "2.0", "generator": "3D Scan"],
            "scene": 0, "scenes": [["nodes": [0]]], "nodes": [["mesh": 0, "name": "Scan"]],
            "meshes": [["name": "Scan", "primitives": primitives]],
            "materials": materials, "accessors": accessors, "bufferViews": views,
            "buffers": [["byteLength": bin.count]],
        ]
        if !images.isEmpty {
            root["images"] = images
            root["samplers"] = [["magFilter": 9729, "minFilter": 9987]]
            root["textures"] = images.indices.map { ["source": $0, "sampler": 0] }
        }
        var json = try JSONSerialization.data(withJSONObject: root, options: [.sortedKeys])
        while json.count % 4 != 0 { json.append(0x20) }

        var out = Data()
        out.append(le: UInt32(0x4654_6C67))                       // "glTF"
        out.append(le: UInt32(2))
        out.append(le: UInt32(12 + 8 + json.count + 8 + bin.count))
        out.append(le: UInt32(json.count))
        out.append(le: UInt32(0x4E4F_534A))                       // "JSON"
        out.append(json)
        out.append(le: UInt32(bin.count))
        out.append(le: UInt32(0x004E_4942))                       // "BIN"
        out.append(bin)
        return out
    }
}

/// Wavefront OBJ + MTL + textures: metres, Y up.
enum OBJWriter {
    static func files(_ mesh: ScanMesh) -> [(name: String, data: Data)] {
        var obj = "# metres, Y up\nmtllib model.mtl\n", mtl = ""
        var textures: [(name: String, data: Data)] = []
        var vertexBase = 1, uvBase = 1

        for (n, part) in mesh.parts.enumerated() {
            obj += "o part\(n)\n"
            for p in part.positions { obj += "v \(p.x) \(p.y) \(p.z)\n" }
            for t in part.uvs { obj += "vt \(t.x) \(t.y)\n" }
            for v in part.normals { obj += "vn \(v.x) \(v.y) \(v.z)\n" }
            obj += "usemtl material\(n)\n"
            for t in stride(from: 0, to: part.indices.count - 2, by: 3) {
                obj += "f"
                for i in part.indices[t..<(t + 3)] {
                    let v = vertexBase + Int(i)
                    obj += part.uvs.isEmpty ? " \(v)//\(v)" : " \(v)/\(uvBase + Int(i))/\(v)"
                }
                obj += "\n"
            }
            vertexBase += part.positions.count
            uvBase += part.uvs.count

            mtl += "newmtl material\(n)\nKa 0 0 0\nKd 1 1 1\nKs 0 0 0\nillum 1\n"
            if !part.uvs.isEmpty {
                func add(_ image: TextureImage?, _ suffix: String, _ keys: [String]) {
                    guard let image else { return }
                    let name = "\(suffix)\(n).\(image.fileExtension)"
                    textures.append((name, image.data))
                    for key in keys { mtl += "\(key) \(name)\n" }
                }
                add(part.baseColor, "color", ["map_Kd"])
                add(part.normalMap, "normal", ["norm"])
                add(part.occlusion, "occlusion", ["map_Ka"])
            }
        }
        return [("model.obj", Data(obj.utf8)), ("model.mtl", Data(mtl.utf8))] + textures
    }
}

/// Binary STL for 3D printing: millimetres, Z up, standing on the bed. Slicers assume exactly that.
enum STLWriter {
    static func data(_ mesh: ScanMesh) -> Data {
        let lowest = mesh.bounds.min.y
        func convert(_ p: SIMD3<Float>) -> SIMD3<Float> { SIMD3(p.x, -p.z, p.y - lowest) * 1000 }

        var body = Data()
        var count: UInt32 = 0
        for part in mesh.parts {
            for t in stride(from: 0, to: part.indices.count - 2, by: 3) {
                let a = convert(part.positions[Int(part.indices[t])])
                let b = convert(part.positions[Int(part.indices[t + 1])])
                let c = convert(part.positions[Int(part.indices[t + 2])])
                let cross = simd_cross(b - a, c - a), length = simd_length(cross)
                guard length > 0 else { continue }
                for v in [cross / length, a, b, c] {
                    body.append(le: v.x); body.append(le: v.y); body.append(le: v.z)
                }
                body.append(le: UInt16(0))
                count += 1
            }
        }
        var out = Data("binary STL, millimetres".utf8)
        out.append(Data(count: 80 - out.count))
        out.append(le: count)
        out.append(body)
        return out
    }
}
