import Combine
import SwiftUI
import WidgetKit

/// PROTOTYPE M7.1: answers the open questions of #68 on the device. Never shows the session or the team
/// identifier, so the report can be pasted anywhere.
struct DiagnosticsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var log = SharedStore.log
    @State private var copied = false
    @State private var vpn = Connection.vpn()

    private let tick = Timer.publish(every: 2, on: .main, in: .common).autoconnect()

    private var facts: [(String, String)] {
        let session = SharedStore.loadSession()
        return [
            (Texts.group, SharedStore.container == nil ? Texts.missing : "\(Texts.ok) (\(SigningProfile.maskedGroup))"),
            (Texts.keychain, SharedStore.keychainStatus),
            (Texts.signedIn, session?.expires.map { "until \(Format.dateTime($0))" } ?? Texts.no),
            (Texts.signedUntil, SigningProfile.current?.expires.map(Format.dateTime) ?? Texts.unknown),
            (Texts.network, vpn),
        ]
    }

    private var widgetFacts: [(String, String)] {
        guard let last = log.last else { return [(Texts.widgetSection, Texts.noAttempt)] }
        return [
            (Texts.widgetSeesSession, last.sawSession ? Texts.yes : Texts.no),
            (Texts.keychain, last.keychain),
            (Texts.lastOK, SharedStore.lastState.map { Format.dateTime($0.date) } ?? Texts.neverLoaded),
        ]
    }

    private var report: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        let lines = ["Taskroom prototype, build \(version), iOS \(UIDevice.current.systemVersion)", "", Texts.appSection]
            + facts.map { "\($0.0): \($0.1)" } + ["", Texts.widgetSection]
            + widgetFacts.map { "\($0.0): \($0.1)" } + ["", Texts.logSection]
            + log.reversed().map(\.line) + ["", Texts.appLogSection]
            + SharedStore.appStarts.reversed().map(\.line)
        return lines.joined(separator: "\n")
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button(copied ? Texts.copied : Texts.copyReport) {
                        UIPasteboard.general.string = report
                        copied = true
                    }
                    Button(Texts.reloadWidget) { WidgetCenter.shared.reloadAllTimelines() }
                }
                Section(Texts.appSection) { rows(facts) }
                Section(Texts.widgetSection) { rows(widgetFacts) }
                Section(Texts.appLogSection) {
                    ForEach(SharedStore.appStarts.suffix(10).reversed()) { Text($0.line).font(.caption) }
                }
                Section(Texts.logSection) {
                    ForEach(log.reversed()) { attempt in
                        Text(attempt.line).font(.caption).foregroundStyle(attempt.ok ? Palette.ink : attempt.skipped ? Palette.inkMuted : Palette.danger)
                    }
                }
            }
            .navigationTitle(Texts.diagnostics)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button(Texts.done) { dismiss() } }
        }
        .onReceive(tick) { _ in
            log = SharedStore.log
            vpn = Connection.vpn()
        }
    }

    private func rows(_ facts: [(String, String)]) -> some View {
        ForEach(facts, id: \.0) { fact in
            LabeledContent(fact.0, value: fact.1).font(.subheadline)
        }
    }
}
