import SwiftUI
import UIKit

/// Light or dark for what iOS draws itself: clock, battery and keyboard. It also decides what the page takes for the
/// device, which matters for System. Set on the window, because `preferredColorScheme` does not reliably lead back to
/// the device.
struct WindowAppearance: UIViewRepresentable {
    let appearance: Look.Appearance

    func makeUIView(context: Context) -> Probe { Probe() }

    func updateUIView(_ view: Probe, context: Context) {
        switch appearance {
        case .light: view.style = .light
        case .dark: view.style = .dark
        case .system: view.style = .unspecified
        }
    }

    final class Probe: UIView {
        var style = UIUserInterfaceStyle.unspecified { didSet { apply() } }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            apply()
        }

        private func apply() { window?.overrideUserInterfaceStyle = style }
    }
}
