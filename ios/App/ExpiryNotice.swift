import Foundation

/// SideStore signs the app for seven days. From two days before the end, the app says so when it is opened, at
/// most once a day (spec M7, story 4).
enum ExpiryNotice {
    private static let daysBefore = 2
    private static let shownKey = "expiry-notice-shown"

    /// The end of the signature if the notice is due now. Counts as shown from then on.
    static func due(at now: Date = .now) -> Date? {
        guard let expires, Format.days(from: now, to: expires) <= daysBefore else { return nil }
        let today = Format.day(now)
        guard UserDefaults.standard.string(forKey: shownKey) != today else { return nil }
        UserDefaults.standard.set(today, forKey: shownKey)
        return expires
    }

    private static var expires: Date? {
        #if DEBUG
        // The simulator has no signature that expires. The tests start the app with `-signed-until <date>`.
        if let text = UserDefaults.standard.string(forKey: "signed-until") {
            return ISO8601DateFormatter().date(from: text)
        }
        #endif
        return SigningProfile.current?.expires
    }
}
