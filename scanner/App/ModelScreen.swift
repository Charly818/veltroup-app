import QuickLook
import RealityKit
import SwiftUI

struct ModelScreen: View {
    let scan: Scan

    @Environment(ScanStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var builder = ModelBuilder()
    @State private var loaded: LoadedModel?
    @State private var loadError: String?
    @State private var buildAttempt = 0
    @State private var arFile: URL?
    @State private var shared: SharedFile?
    @State private var exporting: ExportFormat?
    @State private var exportError: String?
    @State private var newName = ""
    @State private var renaming = false
    @State private var confirmDelete = false

    /// The value in the navigation path does not change when the scan is renamed.
    private var current: Scan { store.scans.first { $0.id == scan.id } ?? scan }

    var body: some View {
        Group {
            if let loaded { viewer(loaded) }
            else if let loadError {
                ContentUnavailableView("Could not open the model", systemImage: "exclamationmark.triangle", description: Text(loadError))
            }
            else if scan.hasModel { ProgressView().controlSize(.large) }
            else { building }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .navigationTitle(current.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { menu }
        .task(id: buildAttempt) {
            if !scan.hasModel {
                await builder.build(scan)
                guard builder.state == .done else { return }
                store.reload()
            }
            do { loaded = try await LoadedModel(url: scan.model) }
            catch is CancellationError {}
            catch { loadError = error.localizedDescription }
        }
        .quickLookPreview($arFile)
        .sheet(item: $shared) { ShareSheet(url: $0.url) }
        .alert("Rename", isPresented: $renaming) {
            TextField("Name", text: $newName)
            Button("Save") { store.rename(current, to: newName) }
            Button("Cancel", role: .cancel) {}
        }
        .alert("Could not export", isPresented: .init(get: { exportError != nil }, set: { if !$0 { exportError = nil } })) {
            Button("OK") {}
        } message: { Text(exportError ?? "") }
        .confirmationDialog("Delete this scan?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { store.delete(current); dismiss() }
        }
    }

    // MARK: Building

    @ViewBuilder private var building: some View {
        VStack(spacing: 18) {
            if case .failed(let message) = builder.state {
                Image(systemName: "exclamationmark.triangle").font(.largeTitle).foregroundStyle(.yellow)
                Text("The model did not come out").font(.title3.bold())
                Text("Usually there were too few overlapping photos or too little light. The photos are kept, so you can try again.")
                    .foregroundStyle(.secondary)
                Text(message).font(.caption).foregroundStyle(.tertiary)
                Button("Try again") { buildAttempt += 1 }.buttonStyle(.borderedProminent).foregroundStyle(.black)
            } else {
                Text(builder.progress, format: .percent.precision(.fractionLength(0)))
                    .font(.system(size: 64, weight: .bold, design: .rounded).monospacedDigit())
                ProgressView(value: min(max(builder.progress, 0), 1))
                Text(builder.stage).font(.headline)
                if let seconds = builder.remaining, seconds.isFinite, seconds > 0 {
                    Text("About \(Duration.seconds(seconds).formatted(.units(allowed: [.minutes, .seconds], width: .wide, maximumUnitCount: 1))) left")
                        .foregroundStyle(.secondary)
                }
                Text("Keep the app open. If you leave this screen, building starts over.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .multilineTextAlignment(.center)
        .padding(32)
    }

    // MARK: Finished model

    private func viewer(_ model: LoadedModel) -> some View {
        VStack(spacing: 0) {
            RealityView { content in
                content.camera = .virtual
                content.add(model.stage)
            }
            .realityViewCameraControls(.orbit)
            .accessibilityLabel("3D model")

            VStack(spacing: 14) {
                if builder.incomplete {
                    Label("Some photos did not match, so part of the object may be missing.", systemImage: "exclamationmark.triangle")
                        .font(.footnote).foregroundStyle(.yellow)
                }
                HStack {
                    figure("Width", model.size.x)
                    figure("Height", model.size.y)
                    figure("Depth", model.size.z)
                }
                Text("Export").font(.headline).frame(maxWidth: .infinity, alignment: .leading)
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    ForEach(ExportFormat.allCases) { format in
                        Button { export(format, size: model.size) } label: {
                            VStack(spacing: 2) {
                                if exporting == format { ProgressView() } else { Text(format.title).font(.headline) }
                                Text(format.purpose).font(.caption2).foregroundStyle(.secondary)
                            }
                            .frame(maxWidth: .infinity, minHeight: 40)
                        }
                        .buttonStyle(.bordered)
                        .tint(.white)
                        .disabled(exporting != nil)
                    }
                }
                Button { arFile = scan.model } label: {
                    Label("View in your room", systemImage: "arkit").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .foregroundStyle(.black)
                .controlSize(.large)
            }
            .padding()
            .background(.bar)
        }
    }

    private func figure(_ title: LocalizedStringKey, _ metres: Float) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(Measurement(value: Double(metres) * 100, unit: UnitLength.centimeters),
                 format: .measurement(width: .abbreviated, usage: .asProvided, numberFormatStyle: .number.precision(.fractionLength(1))))
                .font(.headline.monospacedDigit())
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private var menu: some View {
        Menu("More", systemImage: "ellipsis.circle") {
            Button("Rename", systemImage: "pencil") { newName = current.name; renaming = true }
            if current.hasModel, current.hasPhotos {
                Button("Delete photos (\(current.photoBytes.formatted(.byteCount(style: .file))))", systemImage: "photo.stack") {
                    store.deletePhotos(of: current)
                }
            }
            Button("Delete scan", systemImage: "trash", role: .destructive) { confirmDelete = true }
        }
    }

    private func export(_ format: ExportFormat, size: SIMD3<Float>) {
        exporting = format
        let source = scan.model, name = current.name
        Task {
            do {
                let file = try await Task.detached(priority: .userInitiated) {
                    try ModelExporter.export(usdz: source, as: format, name: name, realSize: size)
                }.value
                shared = SharedFile(url: file)
            } catch { exportError = error.localizedDescription }
            exporting = nil
        }
    }
}

private extension ExportFormat {
    var purpose: LocalizedStringKey {
        switch self {
        case .glb: "Blender, games, web"
        case .usdz: "iPhone, AR"
        case .obj: "Any 3D editor"
        case .stl: "3D printing"
        }
    }
}

/// The model centred and scaled to a convenient size for the viewer, plus its true size.
@MainActor
private struct LoadedModel {
    let stage: Entity
    let size: SIMD3<Float>

    init(url: URL) async throws {
        let model = try await Entity(contentsOf: url)
        let bounds = model.visualBounds(relativeTo: nil)
        size = bounds.extents
        let factor = 1 / max(bounds.extents.max(), 0.0001)
        let holder = Entity()
        holder.addChild(model, preservingWorldTransform: true)
        holder.scale = SIMD3(repeating: factor)
        holder.position = -bounds.center * factor
        stage = Entity()
        stage.addChild(holder)
        // Start from a corner: a flat front view does not look like 3D.
        stage.orientation = simd_quatf(angle: -0.6, axis: [0, 1, 0])
        for (direction, power) in [(SIMD3<Float>(1, 2, 2), Float(2500)), (SIMD3<Float>(-2, 1, -1), Float(1200))] {
            let light = DirectionalLight()
            light.light.intensity = power
            light.look(at: .zero, from: direction, relativeTo: nil)
            stage.addChild(light)
        }
    }
}

private struct SharedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

private struct ShareSheet: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        let controller = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        // The exported copy is not needed once it is sent or saved.
        controller.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        return controller
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
