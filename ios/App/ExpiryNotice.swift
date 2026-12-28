import Foundation

/// SideStore signs the app for seven days. From two days before the end, the app says so when it is opened, at
/// most once a day (spec M7, story 4).
///
/// The app only knows the end from its installation: Refreshing in SideStore renews the signature on the iPhone, but
/// not the date inside the app (github.com/SideStore/SideStore/issues/1849). Hence the wording of the notice.
enum ExpiryNotice {
    private static let daysBefore = 2
    private static let shownKey = "expiry-notice-shown"

    /// The end of the signature if the notice is due now. Counts as shown from then on.
    static func due(at now: Date = .now) -> Date? {
        // Still running after the end: it has been refreshed, and the date is of no use any more.
        guard let expires, expires > now, Format.days(from: now, to: expires) <= daysBefore else { return nil }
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
