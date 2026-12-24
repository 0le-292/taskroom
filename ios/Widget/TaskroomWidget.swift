import SwiftUI
import WidgetKit

/// PROTOTYPE M7.1: one plain medium widget that also shows how its last request went.
@main
struct TaskroomWidgetBundle: WidgetBundle {
    var body: some Widget { TaskroomWidget() }
}

struct TaskroomWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "taskroom", provider: Provider()) { entry in
            WidgetView(entry: entry)
        }
        .configurationDisplayName(Texts.widgetName)
        .description(Texts.widgetDescription)
        .supportedFamilies([.systemMedium])
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let state: LastState?
    let attempt: Attempt?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, state: nil, attempt: nil) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: .now, state: SharedStore.lastState, attempt: SharedStore.log.last))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            let attempt = await load()
            SharedStore.append(attempt)
            let entry = Entry(date: .now, state: SharedStore.lastState, attempt: attempt)
            // iOS decides when it really runs again; this is only the earliest moment.
            completion(Timeline(entries: [entry], policy: .after(.now + 15 * 60)))
        }
    }

    /// Up to three tries: VPN On Demand needs the first request to start Tailscale at all.
    private func load() async -> Attempt {
        let start = Date()
        let vpnBefore = Connection.vpn()
        let network = await Connection.network()
        let appOpen = SharedStore.appLastActive.map { start.timeIntervalSince($0) < 15 } ?? false
        let session = SharedStore.loadSession()

        func finish(ok: Bool, _ result: String, tries: Int) -> Attempt {
            Attempt(
                date: start, ok: ok, result: result, tries: tries, seconds: Date().timeIntervalSince(start),
                network: network, vpnBefore: vpnBefore, vpnAfter: Connection.vpn(), appOpen: appOpen,
                sawSession: session != nil, keychain: SharedStore.keychainStatus
            )
        }

        guard let session else { return finish(ok: false, "no session", tries: 0) }
        var problem = ""
        for number in 1...3 {
            do {
                let tasks = try await TaskroomAPI.openTasks(session)
                SharedStore.lastState = LastState(date: .now, tasks: tasks)
                return finish(ok: true, Texts.ok, tries: number)
            } catch TaskroomAPI.Failure.signedOut {
                return finish(ok: false, "signed out", tries: number)
            } catch TaskroomAPI.Failure.http(let status) {
                problem = "HTTP \(status)"
            } catch let error as URLError {
                problem = Self.describe(error)
            } catch {
                problem = "unreadable answer"
            }
            if number < 3 { try? await Task.sleep(for: .seconds(2)) }
        }
        return finish(ok: false, problem, tries: 3)
    }

    private static func describe(_ error: URLError) -> String {
        switch error.code {
        case .timedOut: return "timeout"
        case .cannotFindHost, .dnsLookupFailed: return "name not found"
        case .notConnectedToInternet: return "offline"
        case .cannotConnectToHost: return "no connection"
        default: return "error \(error.code.rawValue)"
        }
    }
}

struct WidgetView: View {
    let entry: Entry

    private var signedOut: Bool {
        guard let attempt = entry.attempt else { return false }
        return !attempt.sawSession || attempt.result == "signed out"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if signedOut {
                Text(Texts.signInFirst).foregroundStyle(Palette.ink)
            } else if let state = entry.state {
                if state.tasks.isEmpty { Text(Texts.noTasks).foregroundStyle(Palette.inkMuted) }
                ForEach(state.tasks) { task in
                    Link(destination: DeepLink.task(task.id).url) {
                        Text(task.title)
                            .lineLimit(1)
                            .foregroundStyle(Palette.ink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            Spacer(minLength: 0)
            Text(status).font(.caption2).lineLimit(1).minimumScaleFactor(0.8).foregroundStyle(Palette.inkMuted)
        }
        .font(.subheadline)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(Palette.surface, for: .widget)
        .widgetURL(DeepLink.home.url)
    }

    private var status: String {
        let loaded = entry.state.map { Format.short($0.date) } ?? Texts.neverLoaded
        guard let attempt = entry.attempt else { return Texts.noAttempt }
        return "\(Texts.lastOK) \(loaded) · \(Texts.lastTry) \(Format.short(attempt.date)): \(attempt.result)"
    }
}
