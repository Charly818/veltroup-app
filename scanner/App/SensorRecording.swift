import CoreVideo
import Foundation

/// Keeps the first frames of a scan as the sensor gave them. When a scan fails, the file shows why:
/// scripts/replay.py runs the same frames through the same code on a computer.
///
/// File: "SCAN3D1\n", then per frame a little-endian UInt32 length + JSON header and a UInt32 length + raw deflate of
/// depth (UInt16, 0.1 mm, 0 = unknown), hand mask (UInt8, only when `mask`), colour (BGR, half the depth size).
final class SensorRecording: @unchecked Sendable {
    struct Header: Codable {
        var sensor: String, status: Int, frames: Int, milliseconds: Double, calibrated: Bool, mask: Bool
        var width: Int, height: Int, fx: Float, fy: Float, cx: Float, cy: Float
        var distance: Float, covered: Float, known: Float, overlap: Float, error: Float
        var version: String
    }

    static let limit = 120
    private(set) var count = 0
    private var data = Data("SCAN3D1\n".utf8)
    private let queue = DispatchQueue(label: "sensor-recording", qos: .utility)

    /// Call from one thread only.
    func add(_ header: Header, depth: [Float], mask: [UInt8], image: CVPixelBuffer) {
        guard count < Self.limit else { return }
        count += 1
        // The picture belongs to the camera and is reused: copy what is needed now, compress later.
        let color = Self.shrink(image, width: header.width / 2, height: header.height / 2)
        queue.async { [self] in
            let tenths = depth.map { $0 > 0 && $0 < 6.5 ? UInt16($0 * 10_000) : 0 }   // NaN fails both comparisons
            var raw = tenths.withUnsafeBytes { Data($0) }
            raw.append(contentsOf: mask)
            raw.append(color)
            guard let json = try? JSONEncoder().encode(header),
                  let packed = try? (raw as NSData).compressed(using: .zlib) as Data else { return }
            for part in [json, packed] {
                withUnsafeBytes(of: UInt32(part.count).littleEndian) { data.append(contentsOf: $0) }
                data.append(part)
            }
        }
    }

    func write(to url: URL) throws { try queue.sync { try data.write(to: url, options: .atomic) } }

    private static func shrink(_ image: CVPixelBuffer, width: Int, height: Int) -> Data {
        CVPixelBufferLockBaseAddress(image, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
        var out = [UInt8](repeating: 0, count: width * height * 3)
        guard let base = CVPixelBufferGetBaseAddress(image)?.assumingMemoryBound(to: UInt8.self) else { return Data(out) }
        let w = CVPixelBufferGetWidth(image), h = CVPixelBufferGetHeight(image), row = CVPixelBufferGetBytesPerRow(image)
        for y in 0..<height {
            let line = base + (y * h + h / 2) / height * row
            for x in 0..<width {
                let from = line + (x * w + w / 2) / width * 4, to = (y * width + x) * 3
                out[to] = from[0]; out[to + 1] = from[1]; out[to + 2] = from[2]
            }
        }
        return Data(out)
    }
}
