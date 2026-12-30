import SwiftUI

/// What the shell itself shows on top of Taskroom (DESIGN.md 9.2).
enum MessageStyle {
    static let title = Font.custom("Taskroom-Semibold", size: 18, relativeTo: .headline)
    static let text = Font.custom("Taskroom-Regular", size: 14, relativeTo: .subheadline)
    static let button = Font.custom("Taskroom-Medium", size: 14, relativeTo: .subheadline)
    static let buttonHeight: CGFloat = 44
    static let buttonWidth: CGFloat = 240
    static let radius: CGFloat = 8
    static let textGap: CGFloat = 10
    static let buttonGap: CGFloat = 12
    static let sectionGap: CGFloat = 24
    static let pressed = 0.7
}

/// Only visible if loading takes a moment; otherwise it would just flicker.
struct LoadingView: View {
    @State private var visible = false
    @Environment(\.palette) private var palette

    var body: some View {
        Text(Texts.loading)
            .font(MessageStyle.text)
            .foregroundStyle(palette.inkMuted)
            .opacity(visible ? 1 : 0)
            .task {
                try? await Task.sleep(for: .seconds(1))
                visible = true
            }
    }
}

/// Without a connection there is no old state to look at (ADR 0002, spec M7, story 3).
struct UnreachableView: View {
    let busy: Bool
    let tryAgain: () -> Void
    @Environment(\.palette) private var palette

    private var main: MessageButton { MessageButton(fill: palette.accent, ink: palette.onAccent, line: palette.accent) }
    /// Like `.button-primary:disabled` in the web.
    private var locked: MessageButton {
        MessageButton(fill: palette.accentSoft, ink: palette.accentText, line: palette.accentSoft)
    }

    var body: some View {
        VStack(spacing: MessageStyle.sectionGap) {
            VStack(spacing: MessageStyle.textGap) {
                Text(Texts.unreachableTitle).font(MessageStyle.title).foregroundStyle(palette.ink)
                Text(Texts.unreachableHint).font(MessageStyle.text).foregroundStyle(palette.inkSecondary)
            }
            .multilineTextAlignment(.center)
            VStack(spacing: MessageStyle.buttonGap) {
                Button(busy ? Texts.trying : Texts.tryAgain, action: tryAgain)
                    .buttonStyle(busy ? locked : main)
                    .disabled(busy)
                Button(Texts.openTailscale) { TailscaleApp.open() }
                    .buttonStyle(MessageButton(fill: palette.surfaceRaised, ink: palette.ink, line: palette.lineStrong))
            }
        }
        .padding(MessageStyle.sectionGap)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(palette.surface)
    }
}

private struct MessageButton: ButtonStyle {
    let fill: Color
    let ink: Color
    let line: Color

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: MessageStyle.radius)
        configuration.label
            .font(MessageStyle.button)
            .foregroundStyle(ink)
            .frame(width: MessageStyle.buttonWidth)
            .frame(minHeight: MessageStyle.buttonHeight)
            .background(fill, in: shape)
            .overlay(shape.strokeBorder(line, lineWidth: 1))
            .opacity(configuration.isPressed ? MessageStyle.pressed : 1)
            .contentShape(shape)
    }
}
