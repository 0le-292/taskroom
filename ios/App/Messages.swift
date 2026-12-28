import SwiftUI

/// What the shell itself shows on top of Taskroom (DESIGN.md 9.2).
enum MessageStyle {
    static let title = Font.custom("TaskroomWidget-Heading", size: 18, relativeTo: .headline)
    static let cardTitle = Font.custom("TaskroomWidget-Heading", size: 14, relativeTo: .subheadline)
    static let text = Font.custom("TaskroomWidget-Text", size: 14, relativeTo: .subheadline)
    static let buttonHeight: CGFloat = 44
    static let buttonWidth: CGFloat = 240
    static let radius: CGFloat = 6
    static let radiusFloating: CGFloat = 12
    static let gap: CGFloat = 12
    static let padding: CGFloat = 16
    static let sectionGap: CGFloat = 24
    static let lineGap: CGFloat = 4
    static let pressed = 0.7
    // Like `--shadow-popover`.
    static let shadow = Color.black.opacity(0.35)
    static let shadowRadius: CGFloat = 12
    static let shadowOffset: CGFloat = 8
}

/// Only visible if loading takes a moment; otherwise it would just flicker.
struct LoadingView: View {
    @State private var visible = false

    var body: some View {
        Text(Texts.loading)
            .font(MessageStyle.text)
            .foregroundStyle(Palette.inkMuted)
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

    private static let main = MessageButton(fill: Palette.accent, ink: Palette.onAccent, line: Palette.accent)
    /// Like `.button-primary:disabled` in the web.
    private static let locked = MessageButton(fill: Palette.accentSoft, ink: Palette.accentText, line: Palette.accentSoft)

    var body: some View {
        VStack(spacing: MessageStyle.sectionGap) {
            VStack(spacing: MessageStyle.gap) {
                Text(Texts.unreachableTitle).font(MessageStyle.title).foregroundStyle(Palette.ink)
                Text(Texts.unreachableHint).font(MessageStyle.text).foregroundStyle(Palette.inkMuted)
            }
            .multilineTextAlignment(.center)
            VStack(spacing: MessageStyle.gap) {
                Button(busy ? Texts.trying : Texts.tryAgain, action: tryAgain)
                    .buttonStyle(busy ? Self.locked : Self.main)
                    .disabled(busy)
                Button(Texts.openTailscale) { TailscaleApp.open() }
                    .buttonStyle(MessageButton(fill: Palette.surfaceRaised, ink: Palette.ink, line: Palette.line))
            }
        }
        .padding(MessageStyle.sectionGap)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.surfaceSunken)
    }
}

private struct MessageButton: ButtonStyle {
    let fill: Color
    let ink: Color
    let line: Color

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: MessageStyle.radius)
        configuration.label
            .font(MessageStyle.text)
            .foregroundStyle(ink)
            .frame(width: MessageStyle.buttonWidth)
            .frame(minHeight: MessageStyle.buttonHeight)
            .background(fill, in: shape)
            .overlay(shape.strokeBorder(line, lineWidth: 1))
            .opacity(configuration.isPressed ? MessageStyle.pressed : 1)
            .contentShape(shape)
    }
}

/// A tap anywhere on the notice puts it away.
struct ExpiryNoticeView: View {
    let expires: Date
    let dismiss: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: MessageStyle.radiusFloating)
        Button(action: dismiss) {
            HStack(alignment: .top, spacing: MessageStyle.gap) {
                VStack(alignment: .leading, spacing: MessageStyle.lineGap) {
                    Text(Texts.expires(Format.dateTime(expires))).font(MessageStyle.cardTitle).foregroundStyle(Palette.ink)
                    Text(Texts.expiresHint).font(MessageStyle.text).foregroundStyle(Palette.inkMuted)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: "xmark").font(MessageStyle.text).foregroundStyle(Palette.inkMuted)
                    .accessibilityHidden(true)
            }
            .padding(MessageStyle.padding)
            .background(Palette.surfaceRaised, in: shape)
            .overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 1))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .shadow(color: MessageStyle.shadow, radius: MessageStyle.shadowRadius, y: MessageStyle.shadowOffset)
        .padding(.horizontal, MessageStyle.gap)
        .padding(.top, MessageStyle.lineGap)
        .accessibilityHint(Texts.dismiss)
        .accessibilityIdentifier("expiry-notice")
    }
}
