import UIKit

/// Opens Tailscale. iOS tells whether a link found an app, so the next one takes over if not: The button never
/// does nothing.
enum TailscaleApp {
    private static let links = [
        // Not documented. According to Tailscale's support it works on iPhone and Mac; `tailscale://` alone leads
        // to an error message in Tailscale (github.com/delize/tailscale-chrome-helper/issues/1).
        "tailscale://navigate/main/devices",
        // A shortcut with Tailscale's action "Connect", set up by the user (ios/README.md).
        "shortcuts://run-shortcut?name=Connect%20Tailscale",
        // Only if the app Shortcuts was deleted: Tailscale in the App Store, with its button "Open".
        "https://apps.apple.com/app/id1470499037",
    ].compactMap(URL.init(string:))

    @MainActor static func open() {
        Task {
            for link in links {
                if await UIApplication.shared.open(link) { return }
            }
        }
    }
}
