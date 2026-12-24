import Foundation

/// PROTOTYPE M7.1. All visible texts of app and widget in one place, like `web/src/i18n/en.ts`.
enum Texts {
    static let widgetName = "Taskroom"
    static let widgetDescription = "Prototype: shows a few open tasks."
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
}

/// German date and time formats, Europe/Berlin, as everywhere in Taskroom.
enum Format {
    private static func formatter(_ pattern: String) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "de_DE")
        formatter.timeZone = TimeZone(identifier: "Europe/Berlin")
        formatter.dateFormat = pattern
        return formatter
    }

    static func time(_ date: Date) -> String { formatter("HH:mm").string(from: date) }
    static func dateTime(_ date: Date) -> String { formatter("dd.MM.yyyy HH:mm").string(from: date) }
    static func logTime(_ date: Date) -> String { formatter("dd.MM. HH:mm:ss").string(from: date) }

    /// Time today, otherwise date and time.
    static func short(_ date: Date) -> String {
        Calendar.current.isDateInToday(date) ? time(date) : formatter("dd.MM. HH:mm").string(from: date)
    }
}
