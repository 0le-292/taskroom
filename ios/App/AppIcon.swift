import UIKit

/// The icon on the home screen (GLOSSARY.md, App icon). iOS keeps the choice, so the app always asks for it and never
/// stores it. The names are the ones in `web/src/app/appIcon.ts`. Its color follows the Accent color (DESIGN.md 6).
enum AppIcon: String, CaseIterable {
    case lines, t

    /// The name in the asset catalog; the main icon has none.
    private func asset(in accentColor: Look.AccentColor) -> String? {
        switch (self, accentColor) {
        case (.lines, .rust): return nil
        case (.lines, .blue): return "AppIconBlue"
        case (.t, .rust): return "AppIconT"
        case (.t, .blue): return "AppIconTBlue"
        }
    }

    @MainActor static var isChoosable: Bool { UIApplication.shared.supportsAlternateIcons }

    @MainActor static var current: AppIcon {
        let name = UIApplication.shared.alternateIconName
        return allCases.first { icon in Look.AccentColor.allCases.contains { icon.asset(in: $0) == name } } ?? .lines
    }

    /// iOS confirms the change with a message of its own.
    @MainActor func choose(in accentColor: Look.AccentColor) async throws {
        let name = asset(in: accentColor)
        // Without a change there is nothing to confirm.
        guard name != UIApplication.shared.alternateIconName else { return }
        try await UIApplication.shared.setAlternateIconName(name)
    }
}
