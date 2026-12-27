import AVFoundation
import RealityKit
import SwiftUI

enum Capabilities {
    @MainActor static var canScan: Bool {
        #if targetEnvironment(simulator)
        false
        #else
        ObjectCaptureSession.isSupported && PhotogrammetrySession.isSupported
        #endif
    }
}

#if targetEnvironment(simulator)
/// Object Capture is missing from the simulator SDK.
struct CaptureScreen: View {
    let scan: Scan
    let onEnd: (Bool) -> Void
    var body: some View { Button("Close") { onEnd(false) } }
}
#else
struct CaptureScreen: View {
    let scan: Scan
    /// `true` when photos are saved and the model can be built.
    let onEnd: (Bool) -> Void

    @State private var session: ObjectCaptureSession?
    @State private var showReview = false
    @State private var confirmCancel = false
    @State private var error: String?

    /// Fewer photos practically never make a model.
    private static let minimumShots = 20

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let session {
                ObjectCaptureView(session: session).ignoresSafeArea()
                controls(session)
            }
        }
        .task { await start() }
        .onChange(of: session?.state) { _, state in
            switch state {
            case .completed:
                close(finished: true)
            case .failed(let failure):
                showReview = false
                error = Self.explain(failure)
            default: break
            }
        }
        .onChange(of: session?.userCompletedScanPass) { _, done in
            if done == true { review() }
        }
        .sheet(isPresented: $showReview, onDismiss: resume) {
            if let session { PassReview(session: session) { showReview = false } }
        }
        .confirmationDialog("Stop scanning?", isPresented: $confirmCancel, titleVisibility: .visible) {
            Button("Stop and delete photos", role: .destructive) { discard() }
            Button("Continue scanning", role: .cancel) {}
        }
        .alert("Scanning stopped", isPresented: .init(get: { error != nil }, set: { if !$0 { error = nil } })) {
            Button("OK") { endAfterFailure() }
        } message: { Text(error ?? "") }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    private func controls(_ session: ObjectCaptureSession) -> some View {
        VStack(spacing: 12) {
            HStack {
                Button("Close", systemImage: "xmark") {
                    if session.numberOfShotsTaken > 0 { confirmCancel = true } else { discard() }
                }
                .labelStyle(.iconOnly)
                Spacer()
                if session.numberOfShotsTaken > 0 {
                    Text("Photos: \(session.numberOfShotsTaken) / \(session.maximumNumberOfInputImages)")
                        .font(.footnote.monospacedDigit())
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(.ultraThinMaterial, in: .capsule)
                }
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.circle)
            .tint(.white)
            Spacer()
            Text(hint(session))
                .font(.callout.weight(.medium))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(.ultraThinMaterial, in: .rect(cornerRadius: 14))
            actions(session)
        }
        .padding()
    }

    @ViewBuilder private func actions(_ session: ObjectCaptureSession) -> some View {
        switch session.state {
        case .ready:
            primary("Select object") { _ = session.startDetecting() }
        case .detecting:
            HStack {
                Button("Choose again") { _ = session.resetDetection() }
                    .buttonStyle(.bordered).tint(.white).controlSize(.large)
                primary("Start") { session.startCapturing() }
            }
        case .capturing:
            HStack {
                Button("Take photo", systemImage: "camera") { session.requestImageCapture() }
                    .buttonStyle(.bordered).tint(.white).controlSize(.large)
                    .disabled(!session.canRequestImageCapture)
                if session.numberOfShotsTaken >= Self.minimumShots {
                    primary("End pass") { review() }
                }
            }
        default:
            ProgressView().controlSize(.large)
        }
    }

    private func primary(_ title: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(title).frame(maxWidth: .infinity) }
            .buttonStyle(.borderedProminent)
            .foregroundStyle(.black)
            .controlSize(.large)
    }

    /// The most serious problem first, otherwise what to do next.
    private func hint(_ session: ObjectCaptureSession) -> LocalizedStringKey {
        let feedback = session.feedback
        if feedback.contains(.environmentTooDark) { return "Too dark. Turn on more light." }
        if case .limited = session.cameraTracking { return "Move the iPhone slowly so it can find its position." }
        if feedback.contains(.objectTooClose) { return "Too close. Step back." }
        if feedback.contains(.objectTooFar) { return "Too far. Come closer." }
        if feedback.contains(.movingTooFast) { return "Move slower." }
        if feedback.contains(.outOfFieldOfView) { return "Aim at the object." }
        if feedback.contains(.overCapturing) { return "That is enough photos. End the pass." }
        switch session.state {
        case .ready:
            return "Place the object in the center of the screen."
        case .detecting:
            return feedback.contains(.objectNotDetected)
                ? "Object not found automatically. Drag the box edges around it."
                : "Adjust the box so that the whole object is inside."
        case .capturing:
            return feedback.contains(.environmentLowLight)
                ? "A bit dark. The model may be worse." : "Walk slowly around the object until the dial is full."
        case .finishing:
            return "Saving photos…"
        default:
            return "Starting the camera…"
        }
    }

    private func start() async {
        guard session == nil else { return }
        guard await AVCaptureDevice.requestAccess(for: .video) else {
            error = String(localized: "No access to the camera. Allow it in Settings → Apps → 3D Scan.")
            return
        }
        var configuration = ObjectCaptureSession.Configuration()
        configuration.checkpointDirectory = scan.checkpoints
        let new = ObjectCaptureSession()
        new.start(imagesDirectory: scan.images, configuration: configuration)
        session = new
    }

    private func review() {
        session?.pause()
        showReview = true
    }

    /// "Build model" also closes the sheet, and a finishing session must not be resumed.
    private func resume() {
        guard let session, session.isPaused, session.state != .finishing, session.state != .completed else { return }
        session.resume()
    }

    /// A failure in the middle of a long scan still leaves enough photos for a model.
    private func endAfterFailure() {
        if let session, session.numberOfShotsTaken >= Self.minimumShots, scan.hasPhotos {
            close(finished: true)
        } else {
            discard()
        }
    }

    private func discard() {
        session?.cancel()
        try? FileManager.default.removeItem(at: scan.folder)
        close(finished: false)
    }

    /// The capture session must be gone before reconstruction starts: they share memory and GPU.
    private func close(finished: Bool) {
        showReview = false
        session = nil
        onEnd(finished)
    }

    private static func explain(_ error: any Error) -> String {
        switch error as? ObjectCaptureSession.Error {
        case .insufficientStorage(let bytes):
            String(localized: "Not enough free space. Needed: \(bytes.formatted(.byteCount(style: .file))).")
        case .sensorFailed:
            String(localized: "The camera or LiDAR did not respond. Close other camera apps and try again.")
        case .trackingFailed:
            String(localized: "The iPhone lost its position. Try again with more light and slower movement.")
        default:
            error.localizedDescription
        }
    }
}

/// Between passes: what is captured so far and what to do next.
private struct PassReview: View {
    let session: ObjectCaptureSession
    let dismiss: () -> Void

    private var isFull: Bool { session.numberOfShotsTaken >= session.maximumNumberOfInputImages }
    private var canFlip: Bool { !session.feedback.contains(.objectNotFlippable) }

    var body: some View {
        VStack(spacing: 14) {
            Text("Captured so far").font(.title2.bold()).padding(.top, 24)
            ObjectCapturePointCloudView(session: session)
                .frame(maxHeight: .infinity)
            Text(isFull
                 ? "The photo limit is reached. You can build the model."
                 : canFlip
                    ? "One more pass from another height adds detail. Turn the object over to capture its bottom."
                    : "One more pass from another height adds detail. This object is too plain to turn over.")
                .font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)

            Button { session.finish(); dismiss() } label: {
                Label("Build model", systemImage: "cube").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent).foregroundStyle(.black)

            if !isFull {
                Button { session.beginNewScanPass(); dismiss() } label: {
                    Label("Another pass, different height", systemImage: "arrow.up.and.down").frame(maxWidth: .infinity)
                }
                if canFlip {
                    Button { session.beginNewScanPassAfterFlip(); dismiss() } label: {
                        Label("I turned the object over", systemImage: "arrow.trianglehead.2.clockwise.rotate.90")
                            .frame(maxWidth: .infinity)
                    }
                }
            }
            Button("Continue this pass", action: dismiss)
        }
        .buttonStyle(.bordered)
        .controlSize(.large)
        .padding()
        .preferredColorScheme(.dark)
        .presentationDragIndicator(.visible)
    }
}
#endif
