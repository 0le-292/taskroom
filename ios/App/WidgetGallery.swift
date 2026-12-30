#if DEBUG
import SwiftUI
import WidgetKit

/// Only in the test build: draws every widget with the tasks of the confirmed design, so the screenshots
/// can be compared with it. Start the app with `-widget-gallery` and optionally `-large`, `-appearance dark` and
/// `-accentColor blue`.
struct WidgetGallery: View {
    private static let date = ISO8601DateFormatter().date(from: "2026-12-24T14:30:00+01:00")!
    private static let tasks: [WidgetTask] = [
        WidgetTask(id: "a", title: "Wocheneinkauf erledigen"),
        WidgetTask(id: "b", title: "Backup testen", checklistDone: 2, checklistTotal: 5),
        WidgetTask(id: "c", title: "Angebot prüfen", dueDate: "2026-12-24"),
        WidgetTask(id: "d", title: "Rechnung bezahlen", dueDate: "2026-12-22"),
        WidgetTask(id: "e", title: "Switch beschriften", todayMark: "2026-12-24"),
        WidgetTask(id: "f", title: "Paket abholen", todayMark: "2026-12-24"),
        WidgetTask(id: "g", title: "Kündigungsfrist vom Fitnessstudio für nächstes Jahr prüfen und eintragen", dueDate: "2026-12-29"),
        WidgetTask(id: "h", title: "Zahnarzttermin vereinbaren"),
        WidgetTask(id: "i", title: "Netzwerkplan zeichnen", checklistDone: 0, checklistTotal: 3),
        WidgetTask(id: "j", title: "Umzugskartons besorgen"),
        WidgetTask(id: "k", title: "Stern von gestern", todayMark: "2026-12-23"),
        WidgetTask(id: "l", title: "Boden streichen"),
    ]

    static var requested: Bool { ProcessInfo.processInfo.arguments.contains("-widget-gallery") }
    static var look: Look {
        // Arguments of the form `-name value` arrive here.
        let arguments = UserDefaults.standard
        return Look(
            appearance: arguments.string(forKey: "appearance"), accentColor: arguments.string(forKey: "accentColor"))
    }
    private var large: Bool { ProcessInfo.processInfo.arguments.contains("-large") }

    var body: some View {
        VStack(spacing: 16) {
            if large {
                card(.inbox, .systemLarge)
                card(.today, .systemMedium, tasks: [])
            } else {
                card(.today, .systemMedium)
                card(.inbox, .systemMedium, failed: true)
                HStack(spacing: 24) { card(.today, .systemSmall); card(.inbox, .systemSmall) }
                HStack(spacing: 24) { card(.today, .systemSmall, failed: true); card(.inbox, .systemSmall, failed: true) }
            }
            Spacer()
        }
        .padding(.top, 8)
        .frame(maxWidth: .infinity)
        .background(Color(.systemGray4))
    }

    private func card(
        _ content: WidgetContent, _ family: WidgetFamily, tasks: [WidgetTask] = tasks, failed: Bool = false
    ) -> some View {
        let state = LastState(date: Self.date.addingTimeInterval(-25 * 60), tasks: tasks, requestFailed: failed)
        // The smallest sizes iOS uses on current iPhones: what fits here fits everywhere.
        let size = family == .systemSmall ? CGSize(width: 158, height: 158)
            : CGSize(width: 338, height: family == .systemMedium ? 158 : 354)
        return WidgetContentView(
            model: WidgetModel(state: state, content: content, area: .all, at: Self.date), family: family)
            .padding(WidgetStyle.padding)
            .frame(width: size.width, height: size.height)
            .background(WidgetSurface(shape: RoundedRectangle(cornerRadius: 22)))
    }
}
#endif
