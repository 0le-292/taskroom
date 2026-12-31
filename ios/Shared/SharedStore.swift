import Foundation
import Security

/// The session as the web app stores it. The widget only ever reads with it.
struct Session: Codable, Equatable {
    let token: String

    private var payload: [String: Any]? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var base64 = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while base64.count % 4 != 0 { base64 += "=" }
        guard let data = Data(base64Encoded: base64) else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }

    var userID: String? { payload?["id"] as? String }
    var expires: Date? { (payload?["exp"] as? Double).map { Date(timeIntervalSince1970: $0) } }
    var isValid: Bool { (expires ?? .distantPast) > Date() }
}

/// One task of the Inbox, with the fields of the server (`server/widget.go`).
struct WidgetTask: Codable, Hashable, Identifiable {
    let id: String
    let title: String
    var area = ""
    /// `YYYY-MM-DD` or empty, like on the server.
    var dueDate = ""
    var todayMark = ""
    var checklistDone = 0
    var checklistTotal = 0
}

/// One TEP that is not paused, with the fields of the server. They are enough to tell for today and every day after it,
/// without asking again, whether it is open.
struct WidgetTep: Codable, Hashable, Identifiable {
    let id: String
    let title: String
    /// `mon` to `sun`.
    let days: [String]
    /// The last day it was done, `YYYY-MM-DD` or empty.
    var lastDone = ""

    func isOpen(at date: Date) -> Bool {
        days.contains(Format.weekdayKey(date)) && lastDone != Format.day(date)
    }
}

/// Last state: what the last successful request brought.
struct LastState: Codable {
    /// Up to this age the widget does not say how old it is (spec M7, story 15).
    static let freshFor: TimeInterval = 60 * 60

    let date: Date
    let tasks: [WidgetTask]
    /// Optional, because files of earlier versions and servers before M9 do not have them.
    var teps: [WidgetTep]?
    /// A later request failed. Optional, because files of earlier versions do not have it.
    var requestFailed: Bool?
}

/// Storage shared by app and widget: the session in the keychain, the last state and the look as files in the app group.
/// The app writes session and look, the widget the last state; the other side only ever deletes.
enum SharedStore {
    static let container: URL? = SigningProfile.groupID.flatMap {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0)
    }

    // MARK: Files

    private static func read<T: Decodable>(_ type: T.Type, _ name: String) -> T? {
        guard let url = container?.appendingPathComponent(name), let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    private static func write<T: Encodable>(_ value: T?, _ name: String) {
        guard let url = container?.appendingPathComponent(name) else { return }
        guard let value, let data = try? JSONEncoder().encode(value) else {
            try? FileManager.default.removeItem(at: url)
            return
        }
        // Readable for the widget while the iPhone is locked, but not before the first unlock.
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static var lastState: LastState? {
        get { read(LastState.self, "last-state.json") }
        set { write(newValue, "last-state.json") }
    }

    /// Stays after Sign out, like the Settings themselves.
    static var look: Look {
        get { read(Look.self, "look.json") ?? Look() }
        set { write(newValue, "look.json") }
    }

    /// The prototype left logs behind, and possibly the session in a file. Can go once it is replaced everywhere.
    static func removePrototypeFiles() {
        for name in ["widget-log.json", "app-log.json", "app-active.json", "session-fallback.json"] {
            guard let url = container?.appendingPathComponent(name) else { return }
            try? FileManager.default.removeItem(at: url)
        }
    }

    // MARK: Session

    private static let account = "session"

    private static func query() -> [String: Any]? {
        guard let group = SigningProfile.groupID else { return nil }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "taskroom",
            kSecAttrAccount as String: account,
            kSecAttrAccessGroup as String: group,
        ]
    }

    static func loadSession() -> Session? {
        guard var query = query() else { return nil }
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data
        else { return nil }
        return try? JSONDecoder().decode(Session.self, from: data)
    }

    static func save(_ session: Session?) {
        guard let query = query() else { return }
        SecItemDelete(query as CFDictionary)
        guard let session, let data = try? JSONEncoder().encode(session) else { return }
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(item as CFDictionary, nil)
    }

    /// The server no longer accepts this session. Without dropping it, the widget would show the last state again
    /// as soon as Tailscale is off. A newer session, saved by the app in the meantime, stays.
    static func drop(_ session: Session) {
        if loadSession() == session { save(nil) }
    }
}
