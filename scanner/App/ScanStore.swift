import Foundation
import Observation

/// One scan = one folder in Documents/Scans: photos, checkpoints and the finished model.
struct Scan: Identifiable, Codable, Hashable {
    let id: UUID
    var name: String
    let created: Date

    var folder: URL { ScanStore.root.appendingPathComponent(id.uuidString, isDirectory: true) }
    var images: URL { folder.appendingPathComponent("Images", isDirectory: true) }
    var checkpoints: URL { folder.appendingPathComponent("Snapshots", isDirectory: true) }
    var model: URL { folder.appendingPathComponent("model.usdz") }
    var info: URL { folder.appendingPathComponent("scan.json") }

    var hasModel: Bool { FileManager.default.fileExists(atPath: model.path) }
    var hasPhotos: Bool {
        !((try? FileManager.default.contentsOfDirectory(atPath: images.path)) ?? []).isEmpty
    }
    /// Bytes taken by the photos and checkpoints, which are only needed to rebuild the model.
    var photoBytes: Int64 { Self.bytes(in: images) + Self.bytes(in: checkpoints) }

    private static func bytes(in folder: URL) -> Int64 {
        let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: [.fileSizeKey])
        var total: Int64 = 0
        while let file = files?.nextObject() as? URL {
            total += Int64((try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0)
        }
        return total
    }
}

@MainActor @Observable
final class ScanStore {
    nonisolated static let root = URL.documentsDirectory.appendingPathComponent("Scans", isDirectory: true)

    private(set) var scans: [Scan] = []

    init() {
        #if DEBUG
        addDemoScan()
        #endif
        reload()
    }

    /// Folders without photos and without a model are leftovers of a cancelled capture.
    func reload() {
        let files = FileManager.default
        let folders = (try? files.contentsOfDirectory(at: Self.root, includingPropertiesForKeys: nil)) ?? []
        scans = folders.compactMap { folder in
            guard let data = try? Data(contentsOf: folder.appendingPathComponent("scan.json")),
                  let scan = try? JSONDecoder().decode(Scan.self, from: data) else { return nil }
            guard scan.hasModel || scan.hasPhotos else {
                try? files.removeItem(at: folder)
                return nil
            }
            return scan
        }
        .sorted { $0.created > $1.created }
    }

    /// The scan is listed only once it is finished with `reload()`.
    func create() throws -> Scan {
        let now = Date()
        let stamp = now.formatted(.dateTime.day().month().hour().minute())
        let scan = Scan(id: UUID(), name: String(localized: "Scan \(stamp)"), created: now)
        for folder in [scan.images, scan.checkpoints] {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var folder = folder
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? folder.setResourceValues(values)
        }
        try save(scan)
        return scan
    }

    func rename(_ scan: Scan, to name: String) {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        var scan = scan
        scan.name = name
        try? save(scan)
        reload()
    }

    func delete(_ scan: Scan) {
        try? FileManager.default.removeItem(at: scan.folder)
        reload()
    }

    func deletePhotos(of scan: Scan) {
        try? FileManager.default.removeItem(at: scan.images)
        try? FileManager.default.removeItem(at: scan.checkpoints)
        reload()
    }

    private func save(_ scan: Scan) throws {
        try JSONEncoder().encode(scan).write(to: scan.info, options: .atomic)
    }

    #if DEBUG
    /// Object Capture does not exist in the simulator, so screenshots use a ready model.
    private func addDemoScan() {
        guard let path = ProcessInfo.processInfo.environment["DEMO_USDZ"] else { return }
        try? FileManager.default.removeItem(at: Self.root)
        guard var scan = try? create() else { return }
        scan.name = "Demo"
        try? save(scan)
        try? FileManager.default.copyItem(at: URL(fileURLWithPath: path), to: scan.model)
    }
    #endif
}
