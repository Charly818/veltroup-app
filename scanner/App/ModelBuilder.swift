import Observation
import RealityKit
import SwiftUI

/// Turns the photos of a scan into `model.usdz` on the iPhone itself.
@MainActor @Observable
final class ModelBuilder {
    enum State: Equatable { case idle, building, failed(String), done }

    private(set) var state = State.idle
    private(set) var progress = 0.0
    private(set) var stage: LocalizedStringKey = "Preparing photos"
    private(set) var remaining: TimeInterval?
    /// Some photos could not be joined, usually after turning the object over.
    private(set) var incomplete = false

    #if targetEnvironment(simulator)
    func build(_ scan: Scan) async { state = .failed("Simulator") }
    #else
    func build(_ scan: Scan) async {
        guard state != .building else { return }
        state = .building
        progress = 0
        remaining = nil
        incomplete = false
        UIApplication.shared.isIdleTimerDisabled = true
        defer { UIApplication.shared.isIdleTimerDisabled = false }

        // Written aside so that a failed rebuild never destroys a good model.
        let draft = scan.folder.appendingPathComponent("draft.usdz")
        try? FileManager.default.removeItem(at: draft)
        do {
            var configuration = PhotogrammetrySession.Configuration()
            configuration.checkpointDirectory = scan.checkpoints
            let session = try PhotogrammetrySession(input: scan.images, configuration: configuration)
            try session.process(requests: [.modelFile(url: draft)])
            // Leaving the screen cancels the task; the photos stay for another try.
            try await withTaskCancellationHandler {
                for try await output in session.outputs {
                    switch output {
                    case .requestProgress(_, let fraction): progress = fraction
                    case .requestProgressInfo(_, let info):
                        remaining = info.estimatedRemainingTime
                        if let stage = info.processingStage { self.stage = Self.title(stage) }
                    case .stitchingIncomplete: incomplete = true
                    case .requestError(_, let error): throw error
                    case .processingCancelled: throw CancellationError()
                    case .processingComplete:
                        if FileManager.default.fileExists(atPath: scan.model.path) {
                            _ = try FileManager.default.replaceItemAt(scan.model, withItemAt: draft)
                        } else {
                            try FileManager.default.moveItem(at: draft, to: scan.model)
                        }
                        state = .done
                        return
                    default: break
                    }
                }
                throw CancellationError()
            } onCancel: { session.cancel() }
        } catch is CancellationError {
            state = .idle
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    private static func title(_ stage: PhotogrammetrySession.Output.ProcessingStage) -> LocalizedStringKey {
        switch stage {
        case .preProcessing: "Preparing photos"
        case .imageAlignment: "Matching photos"
        case .pointCloudGeneration: "Finding points"
        case .meshGeneration: "Building the shape"
        case .textureMapping: "Applying colors"
        case .optimization: "Final touches"
        @unknown default: "Building the model"
        }
    }
    #endif
}
