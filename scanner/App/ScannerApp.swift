import SwiftUI

@main
struct ScannerApp: App {
    @State private var store = ScanStore()

    var body: some Scene {
        WindowGroup {
            LibraryScreen()
                .environment(store)
                .preferredColorScheme(.dark)
        }
    }
}
