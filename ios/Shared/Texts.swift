import Foundation

/// All visible texts of app and widget in one place, like `web/src/i18n/en.ts`.
enum Texts {
    // Widget
    static let widgetName = "Taskroom"
    static let widgetDescription = "Shows Today or your Inbox."
    static let inbox = "Inbox"
    static let today = "today"
    static let overdue = "overdue"
    static let dueToday = "due today"
    static let todayMark = "Marked for today"
    static let nothingToday = "Nothing for today"
    static let noTasks = "Inbox zero"
    static let signInFirst = "Open Taskroom to sign in"
    static let noSharedStorage = "No access to Taskroom. Install the app again."
    static let asOf = "as of"
    static func more(_ count: Int) -> String { "+\(count) more" }
    static func inInbox(_ count: Int) -> String { "\(count) in Inbox" }
    static func tasks(_ count: Int) -> String { count == 1 ? "task" : "tasks" }

    // App and widget
    static let unreachableTitle = "Can’t reach Taskroom"

    // App
    static let unreachableHint = "Check your connection and Tailscale."
    static let tryAgain = "Try again"
    static let trying = "Trying…"
    static let loading = "Loading…"
    static let openTailscale = "Open Tailscale"
    static func expires(_ date: String) -> String { "This app expires on \(date)" }
    static let expiresHint = "Refresh it in SideStore before then, unless you already have."
    static let dismiss = "Dismisses this notice"
}

/// German date and time formats, Europe/Berlin, as everywhere in Taskroom.
enum Format {
    private static func formatter(_ pattern: String, _ locale: String = "de_DE") -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: locale)
        formatter.timeZone = TimeZone(identifier: "Europe/Berlin")
        formatter.dateFormat = pattern
        return formatter
    }

    static func time(_ date: Date) -> String { formatter("HH:mm").string(from: date) }
    static func dateTime(_ date: Date) -> String { formatter("dd.MM.yyyy, HH:mm").string(from: date) }

    /// The day as the server stores it, `YYYY-MM-DD`.
    static func day(_ date: Date) -> String { formatter("yyyy-MM-dd", "en_US_POSIX").string(from: date) }
    static func dayNumber(_ date: Date) -> String { formatter("d").string(from: date) }
    static func weekday(_ date: Date) -> String { formatter("EEEE", "en_US").string(from: date) }

    /// Time if it is from the same day, otherwise date and time.
    static func short(_ date: Date, at now: Date = .now) -> String {
        day(date) == day(now) ? time(date) : formatter("dd.MM. HH:mm").string(from: date)
    }

    private static let calendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Berlin")!
        return calendar
    }()

    static func nextMidnight(after date: Date) -> Date {
        calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: date))!
    }

    /// Whole calendar days: from today to tomorrow is one, whatever the time.
    static func days(from start: Date, to end: Date) -> Int {
        calendar.dateComponents([.day], from: calendar.startOfDay(for: start), to: calendar.startOfDay(for: end)).day!
    }
}
