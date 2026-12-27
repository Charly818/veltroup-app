import CoreVideo
import Vision
import simd

/// Finds hands in the picture so that fingers do not become part of the model.
struct HandMask {
    /// Bones of a hand as pairs of joints; the last one runs across the palm.
    private static let bones: [(VNHumanHandPoseObservation.JointName, VNHumanHandPoseObservation.JointName)] = [
        (.wrist, .thumbCMC), (.thumbCMC, .thumbMP), (.thumbMP, .thumbIP), (.thumbIP, .thumbTip),
        (.wrist, .indexMCP), (.indexMCP, .indexPIP), (.indexPIP, .indexDIP), (.indexDIP, .indexTip),
        (.wrist, .middleMCP), (.middleMCP, .middlePIP), (.middlePIP, .middleDIP), (.middleDIP, .middleTip),
        (.wrist, .ringMCP), (.ringMCP, .ringPIP), (.ringPIP, .ringDIP), (.ringDIP, .ringTip),
        (.wrist, .littleMCP), (.littleMCP, .littlePIP), (.littlePIP, .littleDIP), (.littleDIP, .littleTip),
        (.indexMCP, .littleMCP),
    ]

    private let request: VNDetectHumanHandPoseRequest = {
        let request = VNDetectHumanHandPoseRequest()
        request.maximumHandCount = 2
        return request
    }()

    /// Line segments in pixels of the depth image.
    struct Segment { var a, b: SIMD2<Float>; var isArm = false }

    /// - Returns: non-zero where a hand is, in the size of the depth image. Empty when no hand is seen.
    func find(in image: CVPixelBuffer, depth: UnsafePointer<Float>, width: Int, height: Int, focal: Float) -> [UInt8] {
        // The phone is upright, the sensor lies on its side.
        try? VNImageRequestHandler(cvPixelBuffer: image, orientation: .right).perform([request])
        var segments: [Segment] = []
        for hand in request.results ?? [] {
            guard let joints = try? hand.recognizedPoints(.all) else { continue }
            func pixel(_ name: VNHumanHandPoseObservation.JointName) -> SIMD2<Float>? {
                guard let joint = joints[name], joint.confidence > 0.3 else { return nil }
                // Upright, origin at the bottom left -> sensor, origin at the top left.
                return SIMD2(Float(1 - joint.location.y) * Float(width), Float(1 - joint.location.x) * Float(height))
            }
            for (from, to) in Self.bones {
                if let a = pixel(from), let b = pixel(to) { segments.append(Segment(a: a, b: b)) }
            }
            if let wrist = pixel(.wrist), let palm = pixel(.middleMCP) {
                segments.append(Segment(a: wrist, b: wrist + (wrist - palm) * 1.8, isArm: true))
            }
        }
        guard !segments.isEmpty else { return [] }
        return Self.draw(segments, image: image, depth: depth, width: width, height: height, focal: focal)
    }

    /// Close to a bone everything is hand; a bit further only what has the colour of this hand.
    static func draw(_ segments: [Segment], image: CVPixelBuffer, depth: UnsafePointer<Float>,
                     width: Int, height: Int, focal: Float) -> [UInt8] {
        CVPixelBufferLockBaseAddress(image, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(image)?.assumingMemoryBound(to: UInt8.self) else { return [] }
        let stride = CVPixelBufferGetBytesPerRow(image)
        let sx = Float(CVPixelBufferGetWidth(image)) / Float(width), sy = Float(CVPixelBufferGetHeight(image)) / Float(height)

        /// Share of red and green: depends on the skin, hardly on the light.
        func chroma(_ x: Int, _ y: Int) -> SIMD2<Float>? {
            let p = base + Int((Float(y) + 0.5) * sy) * stride + Int((Float(x) + 0.5) * sx) * 4
            let b = Float(p[0]), g = Float(p[1]), r = Float(p[2]), sum = r + g + b
            return sum > 60 ? SIMD2(r / sum, g / sum) : nil
        }
        func inside(_ p: SIMD2<Float>) -> Bool { p.x >= 0 && p.y >= 0 && p.x < Float(width) && p.y < Float(height) }

        var samples: [SIMD2<Float>] = [], depths: [Float] = []
        for segment in segments where !segment.isArm {
            let p = (segment.a + segment.b) / 2
            guard inside(p) else { continue }
            if let c = chroma(Int(p.x), Int(p.y)) { samples.append(c) }
            let d = depth[Int(p.y) * width + Int(p.x)]
            if d > 0.05, d < 1.5 { depths.append(d) }
        }
        guard !samples.isEmpty, !depths.isEmpty else { return [] }
        func median(_ values: [Float]) -> Float { values.sorted()[values.count / 2] }
        let skin = SIMD2(median(samples.map(\.x)), median(samples.map(\.y)))
        let metre = focal / median(depths)          // pixels in a metre at the distance of the hand

        var mask = [UInt8](repeating: 0, count: width * height)
        for segment in segments {
            let sure: Float = (segment.isArm ? 0.03 : 0.010) * metre, maybe: Float = (segment.isArm ? 0.06 : 0.028) * metre
            let lo = simd_min(segment.a, segment.b) - maybe, hi = simd_max(segment.a, segment.b) + maybe
            let x0 = max(0, Int(lo.x)), x1 = min(width - 1, Int(hi.x)), y0 = max(0, Int(lo.y)), y1 = min(height - 1, Int(hi.y))
            guard x0 <= x1, y0 <= y1 else { continue }
            let along = segment.b - segment.a, square = max(simd_length_squared(along), 1e-6)
            for y in y0...y1 {
                for x in x0...x1 where mask[y * width + x] == 0 {
                    let p = SIMD2(Float(x), Float(y))
                    let t = min(max(simd_dot(p - segment.a, along) / square, 0), 1)
                    let distance = simd_distance(p, segment.a + along * t)
                    if distance < sure { mask[y * width + x] = 1 }
                    else if distance < maybe, let c = chroma(x, y), simd_distance(c, skin) < 0.045 { mask[y * width + x] = 1 }
                }
            }
        }
        return mask
    }
}
