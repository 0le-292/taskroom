import SwiftUI
import WidgetKit

/// A shell around Taskroom (ADR 0005). Built for iOS is only what a web app cannot do: the widget and the
/// message without a connection.
@main
struct TaskroomApp: App {
    @StateObject private var web = WebModel()
    @Environment(\.scenePhase) private var phase
    @State private var wasInBackground = false

    init() { SharedStore.removePrototypeFiles() }

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            if WidgetGallery.requested { WidgetGallery() } else { content }
            #else
            content
            #endif
        }
    }

    private var content: some View {
        ZStack {
            // Below the clock the page starts, so nothing ever scrolls under it. At the bottom the page itself
            // keeps clear of the home bar.
            WebView(model: web).ignoresSafeArea(edges: .bottom)
            switch web.state {
            case .loading: LoadingView()
            case .ready: EmptyView()
            case .unreachable: UnreachableView(busy: web.busy) { web.tryAgain() }
            }
        }
        .background(Palette.surfaceSunken)
        .preferredColorScheme(.dark)
        .onOpenURL { url in
            if let link = DeepLink(url) { web.open(link) }
        }
        .onChange(of: phase, initial: true) { _, phase in
            switch phase {
            case .active:
                web.becameActive(fromBackground: wasInBackground)
                wasInBackground = false
            case .background:
                wasInBackground = true
                // Leaving the app: whatever changed in it belongs in the widget.
                WidgetCenter.shared.reloadAllTimelines()
            default: break
            }
        }
    }
}
