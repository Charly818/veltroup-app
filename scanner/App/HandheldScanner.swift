import AVFoundation
import Observation
import UIKit

/// Feeds the depth camera into the fusion code and publishes what the screen shows.
@MainActor @Observable
final class HandheldScanner {
    enum Phase: Equatable { case starting, aiming, scanning, finishing, failed(String) }

    private(set) var phase = Phase.starting
    private(set) var isLost = false
    private(set) var isWaiting = false
    private(set) var frames = 0
    /// The model as seen from the camera, in the same frame as the camera picture.
    private(set) var overlay: UIImage?

    var sensor: DepthSensor
    @ObservationIgnored let camera = DepthCamera()
    @ObservationIgnored private var worker: FusionWorker?

    init(sensor: DepthSensor) { self.sensor = sensor }

    /// Enough views for a model that is worth saving.
    var canFinish: Bool { phase == .scanning && frames >= 60 }

    func open() async {
        guard await AVCaptureDevice.requestAccess(for: .video) else {
            phase = .failed(String(localized: "No access to the camera. Allow it in Settings → Apps → 3D Scan."))
            return
        }
        clear()
        phase = .starting
        let camera = camera, sensor = sensor
        do {
            try await Task.detached { try camera.start(sensor) }.value
            phase = .aiming
        } catch { phase = .failed(error.localizedDescription) }
    }

    func close() {
        clear()
        let camera = camera
        Task.detached { camera.stop() }
    }

    func scan() {
        clear()
        let worker = FusionWorker(sensor: sensor) { [weak self] result in
            Task { @MainActor in self?.show(result) }
        }
        self.worker = worker
        camera.queue.async { [camera] in camera.onFrame = worker.add }
        phase = .scanning
    }

    /// Back to aiming, the collected data is dropped.
    func restart() {
        clear()
        phase = .aiming
    }

    /// Writes the model to `url`. False when there was too little data; scanning can go on then.
    func finish(to url: URL) async throws -> Bool {
        guard let worker else { return false }
        phase = .finishing
        await pause()
        let done = try await Task.detached(priority: .userInitiated) { try worker.save(to: url) }.value
        if !done {
            camera.queue.async { [camera] in camera.onFrame = worker.add }
            phase = .scanning
        }
        return done
    }

    private func pause() async {
        await withCheckedContinuation { done in
            camera.queue.async { [camera] in camera.onFrame = nil; done.resume() }
        }
    }

    private func clear() {
        camera.queue.async { [camera] in camera.onFrame = nil }
        worker = nil
        overlay = nil
        frames = 0
        isLost = false
        isWaiting = false
    }

    private func show(_ result: FusionWorker.Result) {
        guard phase == .scanning, result.worker === worker else { return }
        isWaiting = result.status == FusionWaiting
        isLost = result.status == FusionLost
        frames = result.frames
        overlay = result.image.map { UIImage(cgImage: $0, scale: 1, orientation: sensor == .face ? .leftMirrored : .right) }
    }
}

/// Owns the fusion state; everything happens on the camera's queue.
final class FusionWorker: @unchecked Sendable {
    struct Result { let worker: FusionWorker; let status: FusionStatus; let frames: Int; let image: CGImage? }

    private let fusion: OpaquePointer
    private let hands = HandMask()
    private let report: (Result) -> Void

    init(sensor: DepthSensor, report: @escaping (Result) -> Void) {
        fusion = fusion_create(sensor.fusion)
        self.report = report
    }

    deinit { fusion_destroy(fusion) }

    func add(_ image: CVPixelBuffer, _ depthData: AVDepthData) {
        guard let calibration = depthData.cameraCalibrationData else { return }
        let map = depthData.depthDataMap
        CVPixelBufferLockBaseAddress(map, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        let width = CVPixelBufferGetWidth(map), height = CVPixelBufferGetHeight(map), row = CVPixelBufferGetBytesPerRow(map)
        guard let base = CVPixelBufferGetBaseAddress(map) else { return }
        // Without the padding at the end of rows.
        let depth = [Float](unsafeUninitializedCapacity: width * height) { buffer, count in
            for y in 0..<height { memcpy(buffer.baseAddress! + y * width, base + y * row, width * 4) }
            count = width * height
        }
        let matrix = calibration.intrinsicMatrix, scale = Float(width) / Float(calibration.intrinsicMatrixReferenceDimensions.width)
        let focal = matrix.columns.0.x * scale
        let mask = hands.find(in: image, depth: depth, width: width, height: height, focal: focal)

        CVPixelBufferLockBaseAddress(image, .readOnly)
        let status = depth.withUnsafeBufferPointer { depth in
            mask.withUnsafeBufferPointer { mask in
                var frame = FusionFrame(
                    depth: depth.baseAddress, width: Int32(width), height: Int32(height),
                    fx: focal, fy: matrix.columns.1.y * scale, cx: matrix.columns.2.x * scale, cy: matrix.columns.2.y * scale,
                    bgra: CVPixelBufferGetBaseAddress(image)?.assumingMemoryBound(to: UInt8.self),
                    colorWidth: Int32(CVPixelBufferGetWidth(image)), colorHeight: Int32(CVPixelBufferGetHeight(image)),
                    colorStride: Int32(CVPixelBufferGetBytesPerRow(image)),
                    exclude: mask.isEmpty ? nil : mask.baseAddress)
                return fusion_add(fusion, &frame)
            }
        }
        CVPixelBufferUnlockBaseAddress(image, .readOnly)
        report(Result(worker: self, status: status, frames: Int(fusion_frames(fusion)), image: picture()))
    }

    private func picture() -> CGImage? {
        let width = 320, height = 240
        var pixels = Data(count: width * height * 4)
        pixels.withUnsafeMutableBytes { fusion_render(fusion, Int32(width), Int32(height), $0.bindMemory(to: UInt8.self).baseAddress) }
        return CGImage.rgba(pixels, width: width, height: height)
    }

    func save(to url: URL) throws -> Bool {
        guard let mesh = fusion_extract(fusion) else { return false }
        defer { fusion_mesh_free(mesh) }
        try USDZWriter.data(mesh.pointee).write(to: url, options: .atomic)
        return true
    }
}
