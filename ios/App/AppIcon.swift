import UIKit

/// The icon on the home screen (GLOSSARY.md, App icon). iOS keeps the choice, so the app always asks for it and never
/// stores it. The names are the ones in `web/src/app/appIcon.ts`. Its color follows the Accent color (DESIGN.md 6).
struct AppIcon {
    enum Form: String, CaseIterable { case lines, t }

    /// Automatic follows the icons on the home screen.
    enum Appearance: String, CaseIterable { case automatic, dark }

    var form = Form.lines
    var appearance = Appearance.automatic

    /// The name in the asset catalog; the main icon has none.
    private func asset(in accentColor: Look.AccentColor) -> String? {
        let name = (form == .t ? "T" : "") + (accentColor == .blue ? "Blue" : "") + (appearance == .dark ? "Dark" : "")
        return name.isEmpty ? nil : "AppIcon" + name
    }

    @MainActor static var isChoosable: Bool { UIApplication.shared.supportsAlternateIcons }

    @MainActor static var current: AppIcon {
        let name = UIApplication.shared.alternateIconName
        for form in Form.allCases {
            for appearance in Appearance.allCases {
                let icon = AppIcon(form: form, appearance: appearance)
                if Look.AccentColor.allCases.contains(where: { icon.asset(in: $0) == name }) { return icon }
            }
        }
        return AppIcon()
    }

    /// iOS confirms the change with a message of its own.
    @MainActor func choose(in accentColor: Look.AccentColor) async throws {
        let name = asset(in: accentColor)
        // Without a change there is nothing to confirm.
        guard name != UIApplication.shared.alternateIconName else { return }
        try await UIApplication.shared.setAlternateIconName(name)
    }
}
