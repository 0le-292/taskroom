#if DEBUG
import SwiftUI
import WidgetKit

/// Only in the test build: draws every widget with the tasks of the confirmed design, so the screenshots
/// can be compared with it. Start the app with `-widget-gallery` and optionally `-large` or `-teps`, `-appearance dark`
/// and `-accentColor blue`.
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
    /// Seven of them are open on that Thursday.
    private static let teps: [WidgetTep] = [
        WidgetTep(id: "t1", title: "10 Minuten lesen", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]),
        WidgetTep(id: "t2", title: "Dehnen", days: ["mon", "thu"], lastDone: "2026-12-21"),
        WidgetTep(id: "t3", title: "Schon geschafft", days: ["thu"], lastDone: "2026-12-24"),
        WidgetTep(id: "t4", title: "Erst morgen", days: ["fri"]),
        WidgetTep(id: "t5", title: "Vokabeln wiederholen", days: ["tue", "thu"]),
        WidgetTep(id: "t6", title: "Schreibtisch vor dem Feierabend aufräumen und für morgen herrichten", days: ["thu"]),
        WidgetTep(id: "t7", title: "Pflanzen gießen", days: ["thu"]),
        WidgetTep(id: "t8", title: "Gitarre üben", days: ["thu"]),
        WidgetTep(id: "t9", title: "Spazieren gehen", days: ["thu"]),
    ]

    static var requested: Bool { ProcessInfo.processInfo.arguments.contains("-widget-gallery") }
    static var look: Look {
        // Arguments of the form `-name value` arrive here.
        let arguments = UserDefaults.standard
        return Look(
            appearance: arguments.string(forKey: "appearance"), accentColor: arguments.string(forKey: "accentColor"))
    }
    private var large: Bool { ProcessInfo.processInfo.arguments.contains("-large") }
    private var withTeps: Bool { ProcessInfo.processInfo.arguments.contains("-teps") }

    var body: some View {
        VStack(spacing: 16) {
            if withTeps {
                card(.inboxTeps, .systemLarge)
                card(.inboxTeps, .systemMedium, failed: true)
                HStack(spacing: 24) { card(.inboxTeps, .systemSmall); card(.inboxTeps, .systemSmall, failed: true) }
            } else if large {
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
        let state = LastState(
            date: Self.date.addingTimeInterval(-25 * 60), tasks: tasks, teps: Self.teps, requestFailed: failed)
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
