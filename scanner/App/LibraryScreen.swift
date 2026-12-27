import QuickLookThumbnailing
import SwiftUI

struct LibraryScreen: View {
    @Environment(ScanStore.self) private var store
    @State private var path: [Scan] = []
    @State private var capturing: Capture?
    @State private var choosing = false
    @State private var chosen: CaptureMode?
    @State private var showTips = false
    @State private var error: String?

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if store.scans.isEmpty { empty } else { grid }
            }
            .navigationTitle("My scans")
            .navigationDestination(for: Scan.self) { ModelScreen(scan: $0) }
            .safeAreaInset(edge: .bottom) { footer }
            .toolbar {
                Button("Tips", systemImage: "lightbulb") { showTips = true }
            }
            .sheet(isPresented: $showTips) { TipsSheet() }
            // The camera opens only after the sheet is gone, two at once are not presented.
            .sheet(isPresented: $choosing, onDismiss: startChosen) {
                ModeSheet { mode in
                    chosen = mode
                    choosing = false
                }
            }
            .fullScreenCover(item: $capturing, onDismiss: store.reload) { capture in
                switch capture.mode {
                case .around: CaptureScreen(scan: capture.scan) { end(capture.scan, finished: $0) }
                case .handheld: HandheldScreen(scan: capture.scan) { end(capture.scan, finished: $0) }
                }
            }
            .alert("Could not start", isPresented: .init(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK") {}
            } message: { Text(error ?? "") }
            #if DEBUG
            .onAppear {
                if ProcessInfo.processInfo.environment["DEMO_OPEN"] != nil, path.isEmpty, let first = store.scans.first {
                    path = [first]
                }
            }
            #endif
        }
    }

    private func startChosen() {
        guard let mode = chosen else { return }
        chosen = nil
        do { capturing = Capture(scan: try store.create(), mode: mode) }
        catch { self.error = error.localizedDescription }
    }

    private func end(_ scan: Scan, finished: Bool) {
        capturing = nil
        store.reload()
        if finished { path = [scan] }
    }

    private var empty: some View {
        ContentUnavailableView {
            Label("No scans yet", systemImage: "cube.transparent")
        } description: {
            Text("Walk around an object with the iPhone, or turn it in your hand, and get a 3D model.")
        }
    }

    private var grid: some View {
        ScrollView {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 14)], spacing: 14) {
                ForEach(store.scans) { scan in
                    NavigationLink(value: scan) { ScanCard(scan: scan) }
                        .buttonStyle(.plain)
                }
            }
            .padding()
        }
    }

    @ViewBuilder private var footer: some View {
        if Capabilities.canScan || !DepthSensor.available.isEmpty {
            Button {
                choosing = true
            } label: {
                Label("New scan", systemImage: "viewfinder").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .foregroundStyle(.black)
            .controlSize(.large)
            .padding()
        } else {
            Text("Scanning needs an iPhone Pro with LiDAR: iPhone 12 Pro or newer.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding()
        }
    }
}

private struct ScanCard: View {
    let scan: Scan
    @State private var thumbnail: UIImage?
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack {
                Color.white.opacity(0.06)
                if let thumbnail {
                    Image(uiImage: thumbnail).resizable().scaledToFit()
                } else {
                    Image(systemName: scan.hasModel ? "cube" : "hourglass")
                        .font(.largeTitle).foregroundStyle(.secondary)
                }
            }
            .aspectRatio(1, contentMode: .fit)
            VStack(alignment: .leading, spacing: 2) {
                Text(scan.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                Group {
                    if scan.hasModel { Text(scan.created, format: .dateTime.day().month().year()) }
                    else { Text("Model not built yet") }
                }
                .font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            .padding(10)
        }
        .background(Color.white.opacity(0.04))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .accessibilityElement(children: .combine)
        .task(id: scan) {
            guard scan.hasModel else { return }
            let request = QLThumbnailGenerator.Request(
                fileAt: scan.model, size: CGSize(width: 180, height: 180), scale: displayScale, representationTypes: .thumbnail)
            thumbnail = try? await QLThumbnailGenerator.shared.generateBestRepresentation(for: request).uiImage
        }
    }
}

enum CaptureMode { case around, handheld }

private struct Capture: Identifiable {
    let scan: Scan
    let mode: CaptureMode
    var id: UUID { scan.id }
}

private struct ModeSheet: View {
    let choose: (CaptureMode) -> Void

    var body: some View {
        VStack(spacing: 14) {
            Text("How to scan?").font(.title2.bold()).padding(.top, 28)
            if !DepthSensor.available.isEmpty {
                option("Turn it in my hand", "The sensor builds the model live, without photos.", "hand.raised.fingers.spread") { choose(.handheld) }
            }
            if Capabilities.canScan {
                option("Walk around it", "Photos and LiDAR together. The object stands still. Best detail and colors.", "figure.walk") { choose(.around) }
            }
            Spacer(minLength: 0)
        }
        .padding()
        .presentationDetents([.medium])
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
    }

    private func option(_ title: LocalizedStringKey, _ detail: LocalizedStringKey, _ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 16) {
                Image(systemName: icon).font(.title).foregroundStyle(.tint).frame(width: 44)
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.headline)
                    Text(detail).font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            .multilineTextAlignment(.leading)
            .padding()
            .background(Color.white.opacity(0.07), in: .rect(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }
}

struct TipsSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Label("Even, soft light. Avoid harsh shadows.", systemImage: "sun.max")
                Label("Best objects are matte and detailed, 10 cm to 1 m in size.", systemImage: "shippingbox")
                Label("Glass, mirrors, chrome and plain glossy surfaces scan badly.", systemImage: "exclamationmark.triangle")
                Label("Walk around the object slowly. Do not move the object itself during a pass.", systemImage: "figure.walk")
                Label("Make 2–3 passes from different heights. Turn the object over to capture its bottom.", systemImage: "arrow.trianglehead.2.clockwise.rotate.90")
                Label("In your hand: hold the object 25–35 cm from the sensor, turn it slowly and change your grip so that every side is seen.", systemImage: "hand.raised.fingers.spread")
                Label("Keep the app open while the model is being built. It takes a few minutes and warms up the iPhone.", systemImage: "iphone")
            }
            .navigationTitle("Tips")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
    }
}
