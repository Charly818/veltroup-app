import AVFoundation
import Observation
import UIKit

/// Feeds the depth camera into the fusion code and publishes what the screen shows.
@MainActor @Observable
final class HandheldScanner {
    enum Phase: Equatable { case starting, aiming, scanning, finishing, failed(String) }

    /// Why the model does not grow.
    enum Problem { case silent, covered, noDepth, tooClose, tooFar }

    private(set) var phase = Phase.starting
    private(set) var isLost = false
    private(set) var isWaiting = false
    private(set) var problem: Problem?
    /// Metres to whatever is in the circle, 0 when unknown.
    private(set) var distance: Float = 0
    private(set) var frames = 0
    /// The model as seen from the camera, in the same frame as the camera picture.
    private(set) var overlay: UIImage?

    var sensor: DepthSensor
    @ObservationIgnored let camera = DepthCamera()
    @ObservationIgnored private var received = 0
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
        camera.queue.async { [camera] in
            camera.lockColors(true)
            camera.onFrame = worker.add
        }
        phase = .scanning
        Task { [weak self, weak worker] in
            try? await Task.sleep(for: .seconds(3))
            guard let self, let worker, self.worker === worker, self.received == 0 else { return }
            self.problem = .silent
        }
    }

    /// The first frames of this scan in a file, to find out why it fails.
    func recording() async -> URL? {
        guard let worker, worker.recording.count > 0 else { return nil }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("sensor-\(sensor.rawValue).scan3d")
        return await Task.detached {
            do { try worker.recording.write(to: url); return url } catch { return nil }
        }.value
    }

    /// Back to aiming, the collected data is dropped.
    func restart() {
        clear()
        camera.queue.async { [camera] in camera.lockColors(false) }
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
        problem = nil
        distance = 0
        received = 0
    }

    private func show(_ result: FusionWorker.Result) {
        guard phase == .scanning, result.worker === worker else { return }
        isWaiting = result.status == FusionWaiting
        isLost = result.status == FusionLost
        frames = result.frames
        received += 1
        let info = result.info, limits = sensor.fusion
        distance = info.distance
        problem = if result.status == FusionTracking { nil }
            else if info.covered > 0.6 { .covered }
            else if info.distance > limits.maxDepth { .tooFar }
            else if info.distance > 0, info.distance < limits.minDepth + 0.03 { .tooClose }
            else if info.known < 0.33 { .noDepth }
            else { nil }
        overlay = result.image.map { UIImage(cgImage: $0, scale: 1, orientation: sensor == .face ? .leftMirrored : .right) }
    }
}

/// Owns the fusion state; everything happens on the camera's queue.
final class FusionWorker: @unchecked Sendable {
    struct Result { let worker: FusionWorker; let status: FusionStatus; let frames: Int; let info: FusionInfo; let image: CGImage? }

    let recording = SensorRecording()

    private let fusion: OpaquePointer
    private let hands = HandMask()
    private let report: (Result) -> Void

    private let sensor: DepthSensor

    init(sensor: DepthSensor, report: @escaping (Result) -> Void) {
        fusion = fusion_create(sensor.fusion)
        self.sensor = sensor
        self.report = report
    }

    deinit { fusion_destroy(fusion) }

    func add(_ camera: DepthCamera.Frame) {
        let began = CACurrentMediaTime()
        let image = camera.image, map = camera.depth
        CVPixelBufferLockBaseAddress(map, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        let width = CVPixelBufferGetWidth(map), height = CVPixelBufferGetHeight(map), row = CVPixelBufferGetBytesPerRow(map)
        guard let base = CVPixelBufferGetBaseAddress(map) else { return }
        // Without the padding at the end of rows.
        let depth = [Float](unsafeUninitializedCapacity: width * height) { buffer, count in
            for y in 0..<height { memcpy(buffer.baseAddress! + y * width, base + y * row, width * 4) }
            count = width * height
        }
        var focal = Float(width) / 2 / tan(camera.fieldOfView * .pi / 360), focalY = focal
        var cx = Float(width - 1) / 2, cy = Float(height - 1) / 2
        if let calibration = camera.calibration {
            let matrix = calibration.intrinsicMatrix, scale = Float(width) / Float(calibration.intrinsicMatrixReferenceDimensions.width)
            focal = matrix.columns.0.x * scale; focalY = matrix.columns.1.y * scale
            cx = matrix.columns.2.x * scale; cy = matrix.columns.2.y * scale
        }
        let mask = hands.find(in: image, depth: depth, width: width, height: height, focal: focal)

        CVPixelBufferLockBaseAddress(image, .readOnly)
        let status = depth.withUnsafeBufferPointer { depth in
            mask.withUnsafeBufferPointer { mask in
                var frame = FusionFrame(
                    depth: depth.baseAddress, width: Int32(width), height: Int32(height),
                    fx: focal, fy: focalY, cx: cx, cy: cy,
                    bgra: CVPixelBufferGetBaseAddress(image)?.assumingMemoryBound(to: UInt8.self),
                    colorWidth: Int32(CVPixelBufferGetWidth(image)), colorHeight: Int32(CVPixelBufferGetHeight(image)),
                    colorStride: Int32(CVPixelBufferGetBytesPerRow(image)),
                    exclude: mask.isEmpty ? nil : mask.baseAddress)
                return fusion_add(fusion, &frame)
            }
        }
        CVPixelBufferUnlockBaseAddress(image, .readOnly)
        let info = fusion_info(fusion), frames = Int(fusion_frames(fusion)), shown = picture()
        recording.add(.init(
            sensor: sensor.rawValue, status: Int(status.rawValue), frames: frames, milliseconds: (CACurrentMediaTime() - began) * 1000,
            calibrated: camera.calibration != nil, mask: !mask.isEmpty, width: width, height: height, fx: focal, fy: focalY, cx: cx, cy: cy,
            distance: info.distance, covered: info.covered, known: info.known, overlap: info.overlap, error: info.error,
            version: Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""), depth: depth, mask: mask, image: image)
        report(Result(worker: self, status: status, frames: frames, info: info, image: shown))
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
