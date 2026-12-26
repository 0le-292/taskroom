import AppIntents
import SwiftUI
import WidgetKit

@main
struct TaskroomWidgetBundle: WidgetBundle {
    var body: some Widget { TaskroomWidget() }
}

struct TaskroomWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "taskroom", intent: SelectContent.self, provider: Provider()) { entry in
            WidgetView(entry: entry)
        }
        .configurationDisplayName(Texts.widgetName)
        .description(Texts.widgetDescription)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        // The widget paints its own surface up to the edge, see WidgetSurface.
        .contentMarginsDisabled()
    }
}

// MARK: Edit Widget

// Xcode reads these names while building, so they have to stand here instead of in Texts.swift.
enum ContentChoice: String, AppEnum {
    case today, inbox
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Content"
    static var caseDisplayRepresentations: [ContentChoice: DisplayRepresentation] = [
        .today: "Today", .inbox: "Inbox",
    ]
}

enum AreaChoice: String, AppEnum {
    case all, work, personal, sideProjects
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Area"
    static var caseDisplayRepresentations: [AreaChoice: DisplayRepresentation] = [
        .all: "All", .work: "Work", .personal: "Personal", .sideProjects: "Side projects",
    ]

    var area: WidgetArea {
        switch self {
        case .all: return .all
        case .work: return .work
        case .personal: return .personal
        case .sideProjects: return .sideProjects
        }
    }
}

struct SelectContent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Taskroom"
    @Parameter(title: "Content", default: .today) var content: ContentChoice
    @Parameter(title: "Area", default: .all) var area: AreaChoice
}

// MARK: Timeline

struct Entry: TimelineEntry {
    let date: Date
    let state: LastState?
    let attempt: Attempt?
    let content: WidgetContent
    let area: WidgetArea
}

struct Provider: AppIntentTimelineProvider {
    private func entry(_ date: Date, _ attempt: Attempt?, _ choice: SelectContent) -> Entry {
        Entry(
            date: date, state: SharedStore.lastState, attempt: attempt,
            content: choice.content == .inbox ? .inbox : .today, area: choice.area.area)
    }

    func placeholder(in context: Context) -> Entry {
        Entry(date: .now, state: nil, attempt: nil, content: .today, area: .all)
    }

    func snapshot(for choice: SelectContent, in context: Context) async -> Entry {
        entry(.now, SharedStore.log.last, choice)
    }

    func timeline(for choice: SelectContent, in context: Context) async -> Timeline<Entry> {
        let attempt = await Loader.shared.load()
        let now = Date()
        // Later pictures of the same state, in case iOS does not run the widget again in time: "as of"
        // after an hour, and the new day after midnight.
        var dates = [now, Format.nextMidnight(after: now)]
        if let loaded = SharedStore.lastState?.date { dates.append(loaded.addingTimeInterval(3600)) }
        // iOS decides when it really runs again; this is only the earliest moment. While Tailscale is off,
        // a run costs no connection.
        return Timeline(
            entries: dates.filter { $0 >= now }.sorted().map { entry($0, attempt, choice) },
            policy: .after(now + 15 * 60))
    }
}

/// Several widgets ask at the same moment; they share one request and one line in the log.
actor Loader {
    static let shared = Loader()
    private var running: Task<Attempt, Never>?
    private var last: (date: Date, attempt: Attempt)?

    func load() async -> Attempt {
        if let running { return await running.value }
        if let last, last.attempt.ok, Date().timeIntervalSince(last.date) < 5 { return last.attempt }
        let task = Task { await Self.request() }
        running = task
        let attempt = await task.value
        SharedStore.append(attempt)
        last = (.now, attempt)
        running = nil
        return attempt
    }

    /// Asks only while Tailscale is on anyway. Up to three tries, because a connection that has just come
    /// up often loses its first request.
    private static func request() async -> Attempt {
        let start = Date()
        let vpnBefore = Connection.vpn()
        let network = await Connection.network()
        let appOpen = SharedStore.appLastActive.map { start.timeIntervalSince($0) < 15 } ?? false
        let session = SharedStore.loadSession()

        func finish(ok: Bool, _ result: String, tries: Int, detail: String? = nil) -> Attempt {
            Attempt(
                date: start, ok: ok, result: result, tries: tries, seconds: Date().timeIntervalSince(start),
                network: network, vpnBefore: vpnBefore, vpnAfter: Connection.vpn(), appOpen: appOpen,
                sawSession: session != nil, keychain: SharedStore.keychainStatus, detail: detail
            )
        }

        guard let session else { return finish(ok: false, "no session", tries: 0) }
        guard Connection.isOpen(to: TaskroomAPI.baseURL.host()) else {
            return finish(ok: false, Texts.skipped, tries: 0)
        }
        var problem = ""
        var detail: String?
        for number in 1...3 {
            do {
                let tasks = try await TaskroomAPI.inbox(session)
                SharedStore.lastState = LastState(date: .now, tasks: tasks)
                return finish(ok: true, Texts.ok, tries: number)
            } catch TaskroomAPI.Failure.signedOut {
                return finish(ok: false, "signed out", tries: number)
            } catch TaskroomAPI.Failure.http(let status) {
                problem = "HTTP \(status)"
            } catch let error as URLError {
                problem = describe(error)
                detail = Connection.explain(error)
            } catch {
                problem = "unreadable answer"
            }
            if number < 3 { try? await Task.sleep(for: .seconds(2)) }
        }
        if detail != nil, let host = TaskroomAPI.baseURL.host() {
            detail = "\(detail ?? ""), \(await Connection.lookUp(host))"
        }
        return finish(ok: false, problem, tries: 3, detail: detail)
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
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode

    private var signedOut: Bool {
        guard let attempt = entry.attempt else { return false }
        return !attempt.sawSession || attempt.result == "signed out"
    }

    var body: some View {
        Group {
            if signedOut {
                message(Texts.signInFirst)
            } else if let state = entry.state {
                WidgetContentView(
                    model: WidgetModel(
                        state: state, failed: entry.attempt.map { !$0.ok && !$0.skipped } ?? false, content: entry.content, area: entry.area,
                        at: entry.date),
                    family: family)
            } else {
                message(entry.attempt == nil ? Texts.widgetName : Texts.unreachableTitle)
            }
        }
        .padding(WidgetStyle.padding)
        // Only in full color: in the clear and tinted looks of iOS a filled surface would hide the glass.
        .background { if renderingMode == .fullColor { WidgetSurface(shape: ContainerRelativeShape()) } }
        .containerBackground(Palette.surface, for: .widget)
        .widgetURL(DeepLink.home.url)
    }

    private func message(_ text: String) -> some View {
        Text(text).font(WidgetStyle.title).foregroundStyle(Palette.inkMuted)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
