import SwiftUI

/// Colors match `web/src/styles/tokens.css` (theme graphite), checked by `web/src/styles/iphoneColors.test.ts`.
enum Palette {
    static let surfaceSunken = Color(hex: 0x070707)
    static let surface = Color(hex: 0x0F0F0F)
    static let surfaceRaised = Color(hex: 0x191919)
    static let line = Color(hex: 0x252525)
    static let lineStrong = Color(hex: 0x3D3D3D)
    static let ink = Color(hex: 0xE8E8E8)
    static let inkMuted = Color(hex: 0x929292)
    static let accent = Color(hex: 0x69A1E8)
    static let accentSoft = Color(hex: 0x132946)
    static let accentText = Color(hex: 0x8CBAF7)
    static let onAccent = Color(hex: 0x08121F)
    static let danger = Color(hex: 0xDF7F78)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}
