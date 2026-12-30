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
            WidgetView(entry: entry).painted(Look(appearance: "system")).overlay(alignment: .bottom) { Probe(date: entry.date) }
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
    let outcome: Outcome
    let content: WidgetContent
    let area: WidgetArea
    let look: Look
}

/// How the last request ended.
enum Outcome {
    case loaded, failed, signedOut
    /// Not asked, because Tailscale is off. Normal, not a failure.
    case skipped
}

struct Provider: AppIntentTimelineProvider {
    private func entry(_ date: Date, _ outcome: Outcome, _ choice: SelectContent) -> Entry {
        Entry(
            date: date, state: SharedStore.lastState, outcome: outcome,
            content: choice.content == .inbox ? .inbox : .today, area: choice.area.area, look: SharedStore.look)
    }

    func placeholder(in context: Context) -> Entry {
        Entry(date: .now, state: nil, outcome: .loaded, content: .today, area: .all, look: SharedStore.look)
    }

    func snapshot(for choice: SelectContent, in context: Context) async -> Entry {
        let signedIn = SharedStore.loadSession()?.isValid ?? false
        return entry(.now, signedIn ? .skipped : .signedOut, choice)
    }

    func timeline(for choice: SelectContent, in context: Context) async -> Timeline<Entry> {
        let outcome = await Loader.shared.load()
        let now = Date()
        // Later pictures of the same state, in case iOS does not run the widget again in time: "as of"
        // after an hour, and the new day after midnight.
        var dates = [now, Format.nextMidnight(after: now)]
        if let loaded = SharedStore.lastState?.date { dates.append(loaded.addingTimeInterval(LastState.freshFor)) }
        // iOS decides when it really runs again; this is only the earliest moment. While Tailscale is off,
        // a run costs no connection.
        return Timeline(
            entries: dates.filter { $0 >= now }.sorted().map { entry($0, outcome, choice) },
            policy: .after(now + 15 * 60))
    }
}

/// Several widgets ask at the same moment; they share one request.
actor Loader {
    static let shared = Loader()
    private var running: Task<Outcome, Never>?
    private var lastLoaded: Date?

    func load() async -> Outcome {
        if let running { return await running.value }
        // Just long enough for the same moment: a task completed right before leaving the app must show.
        // Without a last state somebody has signed out since.
        if let lastLoaded, Date().timeIntervalSince(lastLoaded) < 1.5, SharedStore.lastState != nil { return .loaded }
        let task = Task { await Self.request() }
        running = task
        let outcome = await task.value
        lastLoaded = outcome == .loaded ? .now : nil
        running = nil
        return outcome
    }

    /// Asks only while Tailscale is on anyway. Up to three tries, because a connection that has just come
    /// up often loses its first request.
    private static func request() async -> Outcome {
        guard let session = SharedStore.loadSession(), session.isValid else { return .signedOut }
        for number in 1...3 {
            // Before every try: Tailscale may have been switched off since the last one.
            guard Connection.isOpen(to: TaskroomAPI.baseURL.host()) else { return number == 1 ? .skipped : failed() }
            do {
                let tasks = try await TaskroomAPI.inbox(session)
                // Signed out while the answer was on its way: nothing of it may stay.
                guard SharedStore.loadSession()?.userID == session.userID else { return .signedOut }
                SharedStore.lastState = LastState(date: .now, tasks: tasks)
                return .loaded
            } catch TaskroomAPI.Failure.signedOut {
                SharedStore.drop(session)
                return .signedOut
            } catch {
                if number < 3 { try? await Task.sleep(for: .seconds(2)) }
            }
        }
        return failed()
    }

    /// Remembered with the last state: "as of" has to stay while nothing is asked, until a request succeeds.
    private static func failed() -> Outcome {
        SharedStore.lastState?.requestFailed = true
        return .failed
    }
}

struct WidgetView: View {
    let entry: Entry
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode
    @Environment(\.palette) private var palette

    var body: some View {
        Group {
            if entry.outcome == .signedOut {
                // Without shared storage, signing in would never help.
                message(SharedStore.container == nil ? Texts.noSharedStorage : Texts.signInFirst)
            } else if let state = entry.state {
                WidgetContentView(
                    model: WidgetModel(state: state, content: entry.content, area: entry.area, at: entry.date),
                    family: family)
            } else {
                // Loaded without a state is only the placeholder of iOS.
                message(entry.outcome == .loaded ? Texts.widgetName : Texts.unreachableTitle)
            }
        }
        .padding(WidgetStyle.padding)
        // Only in full color: in the clear and tinted looks of iOS a filled surface would hide the glass.
        .background { if renderingMode == .fullColor { WidgetSurface(shape: ContainerRelativeShape()) } }
        .containerBackground(palette.surface, for: .widget)
        .widgetURL(DeepLink.home.url)
    }

    private func message(_ text: String) -> some View {
        Text(text).font(WidgetStyle.title).foregroundStyle(palette.ink)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct Probe: View {
    let date: Date
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        VStack(spacing: 2) {
            Text("env \(scheme == .dark ? "DARK" : "LIGHT") \(String(describing: mode)) \(date.formatted(date: .omitted, time: .standard))")
                .font(.system(size: 11)).foregroundStyle(Color.red)
            HStack(spacing: 4) {
                Text("system").font(.system(size: 11)).foregroundStyle(Color(.label)).padding(4).background(Color(.systemBackground))
                Text("dynamic").font(.system(size: 11)).foregroundStyle(Color.red).padding(4)
                    .background(Color(UIColor { $0.userInterfaceStyle == .dark ? .black : .white }))
            }.padding(3).background(Color.green)
        }.padding(.bottom, 14)
    }
}
