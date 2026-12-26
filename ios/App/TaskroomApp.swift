import Combine
import SwiftUI
import WidgetKit

/// PROTOTYPE M7.1: a shell around Taskroom plus a diagnostics strip.
@main
struct TaskroomApp: App {
    @StateObject private var web = WebModel()
    @Environment(\.scenePhase) private var phase
    @State private var showsDiagnostics = false
    @State private var summary = Self.summary()

    private let tick = Timer.publish(every: 5, on: .main, in: .common).autoconnect()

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
        VStack(spacing: 0) {
            Button { showsDiagnostics = true } label: {
                Text(summary)
                    .font(.caption2)
                    .lineLimit(1)
                    .foregroundStyle(Palette.inkMuted)
                    .frame(maxWidth: .infinity, minHeight: 28)
            }
            .accessibilityIdentifier("diagnostics-strip")
            ZStack {
                WebView(model: web)
                if web.unreachable { UnreachableView { web.reload() } }
            }
            .ignoresSafeArea(edges: .bottom)
        }
        .background(Palette.surfaceSunken)
        .preferredColorScheme(.dark)
        .sheet(isPresented: $showsDiagnostics) { DiagnosticsView() }
        .onOpenURL { url in
            guard let link = DeepLink(url) else { return }
            showsDiagnostics = false
            web.open(link)
        }
        .onReceive(tick) { _ in
            guard phase == .active else { return }
            SharedStore.appLastActive = .now
            summary = Self.summary()
        }
        .onChange(of: phase) { _, phase in
            if phase == .active { SharedStore.appLastActive = .now }
            // Leaving the app: whatever changed in it belongs in the widget.
            if phase == .background { WidgetCenter.shared.reloadAllTimelines() }
            summary = Self.summary()
        }
    }

    private static func summary() -> String {
        guard let last = SharedStore.log.last else { return "Prototype · \(Texts.noAttempt) ›" }
        return "Prototype · widget \(Format.short(last.date)): \(last.result) ›"
    }
}

struct UnreachableView: View {
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Text(Texts.unreachableTitle).font(.headline).foregroundStyle(Palette.ink)
            Text(Texts.unreachableHint).font(.subheadline).foregroundStyle(Palette.inkMuted)
            Button(Texts.tryAgain, action: retry).buttonStyle(.borderedProminent).tint(Palette.accent)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.surfaceSunken)
    }
}
