import UIKit

/// The icon on the home screen (GLOSSARY.md, App icon). iOS keeps the choice, so the app always asks for it and never
/// stores it. The names are the ones in `web/src/app/appIcon.ts`.
enum AppIcon: String, CaseIterable {
    case lines, t

    /// The name in the asset catalog; the main icon has none.
    private var asset: String? {
        switch self {
        case .lines: return nil
        case .t: return "AppIconT"
        }
    }

    @MainActor static var isChoosable: Bool { UIApplication.shared.supportsAlternateIcons }
    @MainActor static var current: AppIcon { allCases.first { $0.asset == UIApplication.shared.alternateIconName } ?? .lines }

    /// iOS confirms the change with a message of its own.
    @MainActor func choose() async throws { try await UIApplication.shared.setAlternateIconName(asset) }
}
