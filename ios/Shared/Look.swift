import Foundation

/// Appearance and Accent color (GLOSSARY.md), chosen in the Settings of Taskroom. App and widget only follow
/// (DESIGN.md 9.1).
struct Look: Codable, Equatable {
    enum Appearance: String, Codable { case light, dark, system }
    enum AccentColor: String, Codable, CaseIterable { case rust, blue }

    let appearance: Appearance
    let accentColor: AccentColor

    /// Takes the values as the browser stores them. A missing or unknown one means the default, as in
    /// `web/src/app/deviceSetting.ts`.
    init(appearance: String? = nil, accentColor: String? = nil) {
        self.appearance = appearance.flatMap(Appearance.init) ?? .light
        self.accentColor = accentColor.flatMap(AccentColor.init) ?? .rust
    }

    /// What the page reports, see `WebModel.reportScript`.
    init(reported text: String) {
        let values = try? JSONDecoder().decode([String: String?].self, from: Data(text.utf8))
        self.init(appearance: values?["appearance"] ?? nil, accentColor: values?["accentColor"] ?? nil)
    }
}
