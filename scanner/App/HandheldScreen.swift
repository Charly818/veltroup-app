import AVFoundation
import SwiftUI

struct HandheldScreen: View {
    let scan: Scan
    /// `true` when the model is saved.
    let onEnd: (Bool) -> Void

    @State private var scanner = HandheldScanner(sensor: DepthSensor.available.first ?? .lidar)
    @State private var confirmCancel = false
    @State private var tooLittle = false
    @State private var recording: Recording?

    var body: some View {
        VStack(spacing: 14) {
            HStack {
                Button("Close", systemImage: "xmark") {
                    if scanner.frames > 0 { confirmCancel = true } else { onEnd(false) }
                }
                .labelStyle(.iconOnly).buttonStyle(.bordered).buttonBorderShape(.circle).tint(.white)
                Spacer()
                if scanner.phase == .scanning {
                    Button("Share sensor data", systemImage: "square.and.arrow.up") {
                        Task { recording = await scanner.recording().map(Recording.init) }
                    }
                    .labelStyle(.iconOnly).buttonStyle(.bordered).buttonBorderShape(.circle).tint(.white)
                } else if DepthSensor.available.count > 1 {
                    Picker("Sensor", selection: $scanner.sensor) {
                        Text("LiDAR").tag(DepthSensor.lidar)
                        Text("Face ID camera").tag(DepthSensor.face)
                    }
                    .pickerStyle(.segmented)
                    .disabled(scanner.phase != .aiming)
                }
            }
            camera
            if scanner.phase == .scanning {
                Group {
                    if scanner.distance > 0 {
                        Text("Frames in the model: \(scanner.frames) · distance: \(Int((scanner.distance * 100).rounded())) cm")
                    } else { Text("Frames in the model: \(scanner.frames) · no distance") }
                }
                    .font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
            }
            Text(hint)
                .font(.callout.weight(.medium))
                .foregroundStyle(scanner.isLost || scanner.problem != nil ? .yellow : .primary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity, minHeight: 60)
            actions
        }
        .padding()
        .background(.black)
        .preferredColorScheme(.dark)
        .task(id: scanner.sensor) { await scanner.open() }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear {
            UIApplication.shared.isIdleTimerDisabled = false
            scanner.close()
        }
        .sheet(item: $recording) { ShareSheet(url: $0.url).presentationDetents([.medium, .large]) }
        .confirmationDialog("Stop scanning?", isPresented: $confirmCancel, titleVisibility: .visible) {
            Button("Stop and delete the scan", role: .destructive) { onEnd(false) }
            Button("Continue scanning", role: .cancel) {}
        }
        .alert("Not enough data yet", isPresented: $tooLittle) {
            Button("OK") {}
        } message: { Text("Turn the object a bit more, slowly, and try again.") }
        .alert("Scanning stopped", isPresented: .constant(failure != nil)) {
            Button("OK") { onEnd(false) }
        } message: { Text(failure ?? "") }
    }

    private var failure: String? {
        if case .failed(let message) = scanner.phase { message } else { nil }
    }

    /// The camera picture with the model on top of the real object.
    private var camera: some View {
        CameraPreview(session: scanner.camera.session)
            .overlay {
                if let overlay = scanner.overlay {
                    Color.black.opacity(0.45)
                    Image(uiImage: overlay).resizable().interpolation(.medium).opacity(scanner.isLost ? 0.5 : 1)
                }
                if scanner.phase == .aiming || scanner.isWaiting {
                    Circle().strokeBorder(style: StrokeStyle(lineWidth: 3, dash: [10, 8])).foregroundStyle(.tint).padding(60)
                }
                if scanner.phase == .starting || scanner.phase == .finishing { ProgressView().controlSize(.large) }
            }
            .aspectRatio(3 / 4, contentMode: .fit)
            .clipShape(.rect(cornerRadius: 20))
            .overlay {
                if scanner.isLost { RoundedRectangle(cornerRadius: 20).strokeBorder(.yellow, lineWidth: 4) }
            }
            .frame(maxHeight: .infinity)
            .accessibilityHidden(true)
    }

    private var hint: LocalizedStringKey {
        switch scanner.phase {
        case .starting: "Starting the camera…"
        case .finishing: "Building the model"
        case .failed: ""
        case .aiming:
            scanner.sensor == .face
                ? "Prop the iPhone up with the screen facing you. Hold the object in the circle, 25–35 cm away."
                : "LiDAR gives a rough shape only. Hold a matte, light object of 15 cm or more in the circle, 30–40 cm away. Thin things like a phone need the Face ID camera."
        case .scanning:
            if let problem = scanner.problem { explain(problem) }
            else if scanner.isWaiting { "Hold the object in the circle." }
            else if scanner.isLost { "Lost the object. Turn it back to a side that is already on the model." }
            else { "Turn slowly and show every side. Change your grip so that the parts under your fingers are seen." }
        }
    }

    private func explain(_ problem: HandheldScanner.Problem) -> LocalizedStringKey {
        switch problem {
        case .silent: "The sensor sends no data. Close other camera apps and try again."
        case .covered: "The hand covers the object. Hold it by the edge."
        case .noDepth: "The sensor does not see this surface. It is too close, or it is black, shiny or transparent."
        case .tooClose: "Too close. Move the object away."
        case .tooFar: "The sensor sees only what is behind the object. Bring the object closer. Black, shiny and transparent things do not work."
        }
    }

    @ViewBuilder private var actions: some View {
        HStack {
            if scanner.phase == .scanning {
                Button("Start over") { scanner.restart() }.buttonStyle(.bordered).tint(.white)
                Button { finish() } label: { Text("Done").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent).foregroundStyle(.black)
                    .disabled(!scanner.canFinish)
            } else {
                Button { scanner.scan() } label: { Text("Start").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent).foregroundStyle(.black)
                    .disabled(scanner.phase != .aiming)
            }
        }
        .controlSize(.large)
    }

    private func finish() {
        Task {
            do {
                if try await scanner.finish(to: scan.model) { onEnd(true) } else { tooLittle = true }
            } catch { tooLittle = true }
        }
    }
}

private struct Recording: Identifiable {
    let url: URL
    var id: URL { url }
}

private struct ShareSheet: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

private struct CameraPreview: UIViewRepresentable {
    let session: AVCaptureSession

    final class Layer: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    }

    func makeUIView(context: Context) -> Layer {
        let view = Layer()
        let layer = view.layer as? AVCaptureVideoPreviewLayer
        layer?.session = session
        layer?.videoGravity = .resizeAspect
        return view
    }

    func updateUIView(_ view: Layer, context: Context) {}
}
