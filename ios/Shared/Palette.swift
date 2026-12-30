import SwiftUI

/// All colors of app and widget. They are the ones of the web app (`tokens.css` and `colorRoles.ts` in
/// `web/src/styles/`), checked by `iphoneColors.test.ts` there. What each one is for: DESIGN.md 2.2 and 2.3.
@dynamicMemberLookup
struct Palette {
    struct Surfaces {
        let surface, surfaceRaised, lineStrong, ink, inkSecondary, inkMuted, danger, dangerSoft: UInt32
    }

    struct Accents {
        let accent, accentSoft, accentText, onAccent: UInt32
    }

    static let light = Surfaces(
        surface: 0xFFFFFF, surfaceRaised: 0xFFFFFF, lineStrong: 0xDAD8D5, ink: 0x1F1F1F, inkSecondary: 0x575757,
        inkMuted: 0x686868, danger: 0xBC2F38, dangerSoft: 0xFBE4E4)
    static let dark = Surfaces(
        surface: 0x161616, surfaceRaised: 0x212121, lineStrong: 0x403E3C, ink: 0xEEEDEB, inkSecondary: 0xB9B6B2,
        inkMuted: 0xA09D99, danger: 0xF2898E, dangerSoft: 0x472529)

    static let rustLight = Accents(accent: 0xB4522B, accentSoft: 0xF8E6DF, accentText: 0x944323, onAccent: 0xFFFFFF)
    static let rustDark = Accents(accent: 0xDD7E53, accentSoft: 0x40271C, accentText: 0xF3AC8D, onAccent: 0x230E05)
    static let blueLight = Accents(accent: 0x2A5FCB, accentSoft: 0xE3EBFA, accentText: 0x2C59B3, onAccent: 0xFFFFFF)
    static let blueDark = Accents(accent: 0x82A8F5, accentSoft: 0x232E44, accentText: 0xA0BFFC, onAccent: 0x0B1427)

    private let surfaces: Surfaces
    private let accents: Accents

    init(_ look: Look, onDevice device: ColorScheme) {
        let isDark = look.appearance == .dark || (look.appearance == .system && device == .dark)
        surfaces = isDark ? Self.dark : Self.light
        switch look.accentColor {
        case .rust: accents = isDark ? Self.rustDark : Self.rustLight
        case .blue: accents = isDark ? Self.blueDark : Self.blueLight
        }
    }

    subscript(dynamicMember role: KeyPath<Surfaces, UInt32>) -> Color { Color(hex: surfaces[keyPath: role]) }
    subscript(dynamicMember role: KeyPath<Accents, UInt32>) -> Color { Color(hex: accents[keyPath: role]) }
}

private struct PaletteKey: EnvironmentKey {
    static let defaultValue = Palette(Look(), onDevice: .light)
}

extension EnvironmentValues {
    var palette: Palette {
        get { self[PaletteKey.self] }
        set { self[PaletteKey.self] = newValue }
    }
}

/// Reads light or dark of the device here, so that it also changes in a widget that iOS has already drawn.
private struct Painted: ViewModifier {
    let look: Look
    @Environment(\.colorScheme) private var device

    func body(content: Content) -> some View {
        content.environment(\.palette, Palette(look, onDevice: device))
    }
}

extension View {
    /// Everything inside gets its colors from `@Environment(\.palette)`.
    func painted(_ look: Look) -> some View { modifier(Painted(look: look)) }
}

private extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}
