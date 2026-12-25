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

/// Last state: the tasks of the last successful request.
struct LastState: Codable {
    let date: Date
    let tasks: [WidgetTask]
}

/// One run of the widget, with everything needed to answer the open questions of #68.
struct Attempt: Codable, Identifiable {
    let date: Date
    let ok: Bool
    let result: String
    let tries: Int
    let seconds: Double
    let network: String
    let vpnBefore: String
    let vpnAfter: String
    let appOpen: Bool
    let sawSession: Bool
    let keychain: String
    /// Why the last try failed, as exactly as iOS says it. Missing in logs of build 7 and older.
    let detail: String?

    var id: Date { date }
    /// Tailscale was off, so the widget did not ask at all. Normal, not a failure.
    var skipped: Bool { result == Texts.skipped }

    var line: String {
        [
            Format.logTime(date), result, "\(tries)x, \(Format.seconds(seconds))", network,
            "\(vpnBefore) → \(vpnAfter)", appOpen ? Texts.appOpen : Texts.appClosed, detail,
        ].compactMap { $0 }.joined(separator: " · ")
    }
}

/// One start of the app: does the same connection wake Tailscale when the app is in front?
struct AppStart: Codable, Identifiable {
    let date: Date
    let result: String
    let seconds: Double
    let network: String
    let vpnBefore: String
    let vpnAfter: String

    var id: Date { date }

    var line: String {
        [Format.logTime(date), result, Format.seconds(seconds), network, "\(vpnBefore) → \(vpnAfter)"]
            .joined(separator: " · ")
    }
}

/// PROTOTYPE M7.1. Storage shared by app and widget: the session in the keychain, everything else as
/// files in the app group. App and widget never write the same file.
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

    static var log: [Attempt] { read([Attempt].self, "widget-log.json") ?? [] }

    static func append(_ attempt: Attempt) {
        write(Array((log + [attempt]).suffix(300)), "widget-log.json")
    }

    static var appStarts: [AppStart] { read([AppStart].self, "app-log.json") ?? [] }

    static func append(_ start: AppStart) {
        write(Array((appStarts + [start]).suffix(50)), "app-log.json")
    }

    /// Written by the app every few seconds while it is in front.
    static var appLastActive: Date? {
        get { read(Date.self, "app-active.json") }
        set { write(newValue, "app-active.json") }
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

    /// Result of the last keychain call as text; anything but "ok" is a finding.
    private(set) static var keychainStatus = Texts.unknown

    static func loadSession() -> Session? {
        if var query = query() {
            query[kSecReturnData as String] = true
            var result: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            keychainStatus = describe(status)
            if status == errSecSuccess, let data = result as? Data {
                return try? JSONDecoder().decode(Session.self, from: data)
            }
        }
        // Prototype only: lets the other questions be answered even if the keychain is not shared.
        return read(Session.self, "session-fallback.json")
    }

    static func save(_ session: Session?) {
        guard let query = query() else { return }
        SecItemDelete(query as CFDictionary)
        write(nil as Session?, "session-fallback.json")
        guard let session, let data = try? JSONEncoder().encode(session) else { return }
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        keychainStatus = describe(status)
        if status != errSecSuccess { write(session, "session-fallback.json") }
    }

    private static func describe(_ status: OSStatus) -> String {
        switch status {
        case errSecSuccess: return Texts.ok
        case errSecItemNotFound: return "empty"
        default: return "error \(status)"
        }
    }
}
