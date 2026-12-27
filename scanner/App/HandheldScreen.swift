import AVFoundation
import SwiftUI

struct HandheldScreen: View {
    let scan: Scan
    /// `true` when the model is saved.
    let onEnd: (Bool) -> Void

    @State private var scanner = HandheldScanner(sensor: DepthSensor.available.first ?? .lidar)
    @State private var confirmCancel = false
    @State private var tooLittle = false

    var body: some View {
        VStack(spacing: 14) {
            HStack {
                Button("Close", systemImage: "xmark") {
                    if scanner.frames > 0 { confirmCancel = true } else { onEnd(false) }
                }
                .labelStyle(.iconOnly).buttonStyle(.bordered).buttonBorderShape(.circle).tint(.white)
                Spacer()
                if DepthSensor.available.count > 1 {
                    Picker("Sensor", selection: $scanner.sensor) {
                        Text("LiDAR").tag(DepthSensor.lidar)
                        Text("Face ID camera").tag(DepthSensor.face)
                    }
                    .pickerStyle(.segmented)
                    .disabled(scanner.phase != .aiming)
                }
            }
            camera
            Text(hint)
                .font(.callout.weight(.medium))
                .foregroundStyle(scanner.isLost ? .yellow : .primary)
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
                : "iPhone in one hand, object in the other. Hold it in the circle, 30–40 cm away. LiDAR sees only large shapes, from about 10 cm."
        case .scanning:
            if scanner.isWaiting { "Hold the object in the circle." }
            else if scanner.isLost { "Lost the object. Turn it back to a side that is already on the model." }
            else { "Turn slowly and show every side. Change your grip so that the parts under your fingers are seen." }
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
