import AVFoundation

enum DepthSensor: String, CaseIterable, Identifiable {
    case face, lidar         // the more exact one first, it is preselected
    var id: String { rawValue }

    var device: AVCaptureDevice? {
        switch self {
        case .lidar: .default(.builtInLiDARDepthCamera, for: .video, position: .back)
        case .face: .default(.builtInTrueDepthCamera, for: .video, position: .front)
        }
    }

    static var available: [DepthSensor] { allCases.filter { $0.device != nil } }

    /// The band around the surface has to be wider than the sensor's noise, or the model breaks up.
    /// Published errors: about 1 cm for LiDAR, 0.2–1 mm for the Face ID camera.
    var fusion: FusionConfig {
        switch self {
        case .lidar: FusionConfig(resolution: 128, side: 0.36, truncation: 0.015, minDepth: 0.15, maxDepth: 0.55)
        case .face: FusionConfig(resolution: 176, side: 0.28, truncation: 0.006, minDepth: 0.12, maxDepth: 0.6)
        }
    }
}

/// Streams matching colour and depth images. Buffers stay in the sensor's own landscape orientation, never mirrored.
final class DepthCamera: NSObject, AVCaptureDataOutputSynchronizerDelegate {
    enum Failure: LocalizedError {
        case unavailable
        var errorDescription: String? { String(localized: "This sensor is not available on this iPhone.") }
    }

    struct Frame {
        let image: CVPixelBuffer
        let depth: CVPixelBuffer            // Float32, metres
        let calibration: AVCameraCalibrationData?
        let fieldOfView: Float
    }

    let session = AVCaptureSession()
    /// Called on `queue`. Frames that arrive while it runs are dropped.
    var onFrame: ((Frame) -> Void)?
    let queue = DispatchQueue(label: "depth-frames", qos: .userInitiated)

    /// Horizontal, in degrees: stands in for the calibration when the system does not deliver one.
    private(set) var fieldOfView: Float = 70

    private let video = AVCaptureVideoDataOutput()
    private let depth = AVCaptureDepthDataOutput()
    private var synchronizer: AVCaptureDataOutputSynchronizer?

    /// Blocks while the camera starts: call off the main thread.
    func start(_ sensor: DepthSensor) throws {
        guard let device = sensor.device else { throw Failure.unavailable }
        session.beginConfiguration()
        do {
            defer { session.commitConfiguration() }
            session.sessionPreset = .inputPriority
            session.inputs.forEach(session.removeInput)
            let input = try AVCaptureDeviceInput(device: device)
            guard session.canAddInput(input) else { throw Failure.unavailable }
            session.addInput(input)

            if synchronizer == nil {
                guard session.canAddOutput(video) else { throw Failure.unavailable }
                session.addOutput(video)
                guard session.canAddOutput(depth) else { throw Failure.unavailable }
                session.addOutput(depth)
                video.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
                video.alwaysDiscardsLateVideoFrames = true
                depth.alwaysDiscardsLateDepthData = true
                // Filtering averages over time, which smears a moving object.
                depth.isFilteringEnabled = false
                let new = AVCaptureDataOutputSynchronizer(dataOutputs: [depth, video])
                new.setDelegate(self, queue: queue)
                synchronizer = new
            }

            // 4:3 is the full sensor, the same view as the depth image.
            let formats = device.formats.filter { format in
                let size = format.formatDescription.dimensions
                return size.width * 3 == size.height * 4 && !format.supportedDepthDataFormats.isEmpty
            }.sorted { $0.formatDescription.dimensions.width < $1.formatDescription.dimensions.width }
            guard let format = formats.first(where: { $0.formatDescription.dimensions.width >= 960 }) ?? formats.last,
                  let depthFormat = format.supportedDepthDataFormats.max(by: {
                      $0.formatDescription.dimensions.width < $1.formatDescription.dimensions.width
                  }) else { throw Failure.unavailable }
            try device.lockForConfiguration()
            device.activeFormat = format
            device.activeDepthDataFormat = depthFormat
            device.unlockForConfiguration()
            lockColors(false)
            fieldOfView = format.videoFieldOfView
        }
        session.startRunning()
    }

    /// Locked while scanning: the colours of one object must not depend on what else is in the picture.
    func lockColors(_ locked: Bool) {
        guard let device = (session.inputs.first as? AVCaptureDeviceInput)?.device, (try? device.lockForConfiguration()) != nil else { return }
        defer { device.unlockForConfiguration() }
        let exposure: AVCaptureDevice.ExposureMode = locked ? .locked : .continuousAutoExposure
        let balance: AVCaptureDevice.WhiteBalanceMode = locked ? .locked : .continuousAutoWhiteBalance
        if device.isExposureModeSupported(exposure) { device.exposureMode = exposure }
        if device.isWhiteBalanceModeSupported(balance) { device.whiteBalanceMode = balance }
    }

    func stop() {
        onFrame = nil
        session.stopRunning()
    }

    func dataOutputSynchronizer(_ synchronizer: AVCaptureDataOutputSynchronizer,
                                didOutput data: AVCaptureSynchronizedDataCollection) {
        guard let depth = data.synchronizedData(for: depth) as? AVCaptureSynchronizedDepthData, !depth.depthDataWasDropped,
              let video = data.synchronizedData(for: video) as? AVCaptureSynchronizedSampleBufferData, !video.sampleBufferWasDropped,
              let image = video.sampleBuffer.imageBuffer else { return }
        let calibration = depth.depthData.cameraCalibrationData
        onFrame?(Frame(image: image, depth: depth.depthData.converting(toDepthDataType: kCVPixelFormatType_DepthFloat32).depthDataMap,
                       calibration: calibration, fieldOfView: fieldOfView))
    }
}
