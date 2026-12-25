import Foundation

/// PROTOTYPE M7.1. All visible texts of app and widget in one place, like `web/src/i18n/en.ts`.
enum Texts {
    static let widgetName = "Taskroom"
    static let widgetDescription = "Shows Today or your Inbox."
    static let inbox = "Inbox"
    static let today = "today"
    static let overdue = "overdue"
    static let dueToday = "due today"
    static let todayMark = "Marked for today"
    static let nothingToday = "Nothing for today"
    static let asOf = "as of"
    static func more(_ count: Int) -> String { "+\(count) more" }
    static func inInbox(_ count: Int) -> String { "\(count) in Inbox" }
    static func tasks(_ count: Int) -> String { count == 1 ? "task" : "tasks" }
    static let unreachableTitle = "Can’t reach Taskroom"
    static let unreachableHint = "Check your connection and Tailscale."
    static let tryAgain = "Try again"
    static let diagnostics = "Diagnostics"
    static let done = "Done"
    static let signInFirst = "Open Taskroom to sign in"
    static let noTasks = "Inbox zero"
    static let neverLoaded = "not loaded yet"
    static let noAttempt = "Widget has not run yet"
    static let lastOK = "last ok"
    static let lastTry = "last try"
    static let copyReport = "Copy report"
    static let copied = "Copied"
    static let reloadWidget = "Reload widget"
    static let appSection = "App"
    static let widgetSection = "Widget"
    static let logSection = "Widget log (newest first)"
    static let appLogSection = "App starts (newest first)"
    static let group = "Shared storage"
    static let keychain = "Protected storage"
    static let signedUntil = "Signed until"
    static let signedIn = "Session"
    static let widgetSeesSession = "Widget sees session"
    static let yes = "yes"
    static let no = "no"
    static let ok = "ok"
    static let missing = "MISSING"
    static let unknown = "unknown"
    static let network = "Network"
    static let appOpen = "app open"
    static let appClosed = "app closed"
    static let noVPN = "no VPN"
    static let otherVPN = "other VPN"
    static let tailscale = "Tailscale"
    static let skipped = "skipped"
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
    static func dateTime(_ date: Date) -> String { formatter("dd.MM.yyyy HH:mm").string(from: date) }
    static func logTime(_ date: Date) -> String { formatter("dd.MM. HH:mm:ss").string(from: date) }

    /// The day as the server stores it, `YYYY-MM-DD`.
    static func day(_ date: Date) -> String { formatter("yyyy-MM-dd", "en_US_POSIX").string(from: date) }
    static func dayNumber(_ date: Date) -> String { formatter("d").string(from: date) }
    static func weekday(_ date: Date) -> String { formatter("EEEE", "en_US").string(from: date) }

    /// Time if it is from the same day, otherwise date and time.
    static func short(_ date: Date, at now: Date = .now) -> String {
        day(date) == day(now) ? time(date) : formatter("dd.MM. HH:mm").string(from: date)
    }

    static func seconds(_ value: Double) -> String {
        String(format: "%.1f s", value).replacingOccurrences(of: ".", with: ",")
    }

    static func nextMidnight(after date: Date) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Berlin")!
        return calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: date))!
    }
}
