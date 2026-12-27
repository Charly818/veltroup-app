import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

extension CGImage {
    static func rgba(_ pixels: Data, width: Int, height: Int) -> CGImage? {
        guard let provider = CGDataProvider(data: pixels as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: space,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                       provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }
}

/// Packs a scanned mesh the way AR Quick Look expects it: text USD and a PNG in an aligned ZIP.
enum USDZWriter {
    enum Failure: Error { case image }

    static func data(_ mesh: FusionMesh) throws -> Data {
        let size = Int(mesh.textureSize)
        guard let image = CGImage.rgba(Data(bytes: mesh.rgba, count: size * size * 4), width: size, height: size) else { throw Failure.image }
        let png = NSMutableData()
        guard let file = CGImageDestinationCreateWithData(png, UTType.png.identifier as CFString, 1, nil) else { throw Failure.image }
        CGImageDestinationAddImage(file, image, nil)
        guard CGImageDestinationFinalize(file) else { throw Failure.image }

        // The sensor lies on its side while the phone is upright: turn the model a quarter back.
        func turned(_ p: UnsafeMutablePointer<Float>, _ i: Int) -> String { "(\(p[i * 3 + 1]), \(-p[i * 3]), \(p[i * 3 + 2]))" }
        let vertices = 0..<Int(mesh.vertexCount), triangles = Int(mesh.triangleCount)
        let points = vertices.map { turned(mesh.positions, $0) }.joined(separator: ", ")
        let normals = vertices.map { turned(mesh.normals, $0) }.joined(separator: ", ")
        let uvs = vertices.map { "(\(mesh.uvs[$0 * 2]), \(mesh.uvs[$0 * 2 + 1]))" }.joined(separator: ", ")
        let counts = [String](repeating: "3", count: triangles).joined(separator: ", ")
        let indices = (0..<triangles * 3).map { String(mesh.indices[$0]) }.joined(separator: ", ")

        let usd = """
        #usda 1.0
        (
            defaultPrim = "Scan"
            metersPerUnit = 1
            upAxis = "Y"
        )

        def Xform "Scan"
        {
            def Mesh "Mesh" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                uniform bool doubleSided = 1
                uniform token subdivisionScheme = "none"
                int[] faceVertexCounts = [\(counts)]
                int[] faceVertexIndices = [\(indices)]
                point3f[] points = [\(points)]
                normal3f[] normals = [\(normals)] (
                    interpolation = "vertex"
                )
                texCoord2f[] primvars:st = [\(uvs)] (
                    interpolation = "vertex"
                )
                rel material:binding = </Scan/Material>
            }

            def Material "Material"
            {
                token outputs:surface.connect = </Scan/Material/Surface.outputs:surface>

                def Shader "Surface"
                {
                    uniform token info:id = "UsdPreviewSurface"
                    color3f inputs:diffuseColor.connect = </Scan/Material/Texture.outputs:rgb>
                    float inputs:roughness = 0.9
                    float inputs:metallic = 0
                    token outputs:surface
                }

                def Shader "UV"
                {
                    uniform token info:id = "UsdPrimvarReader_float2"
                    string inputs:varname = "st"
                    float2 outputs:result
                }

                def Shader "Texture"
                {
                    uniform token info:id = "UsdUVTexture"
                    asset inputs:file = @scan_tex0.png@
                    token inputs:sourceColorSpace = "sRGB"
                    float2 inputs:st.connect = </Scan/Material/UV.outputs:result>
                    float3 outputs:rgb
                }
            }
        }

        """
        return ZipArchive.write([("scan.usda", Data(usd.utf8)), ("scan_tex0.png", png as Data)], alignment: 64)
    }
}
