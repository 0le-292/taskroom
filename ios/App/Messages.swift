import SwiftUI

/// What the shell itself shows on top of Taskroom (DESIGN.md 9.2).
enum MessageStyle {
    static let title = Font.custom("TaskroomWidget-Heading", size: 17, relativeTo: .headline)
    static let text = Font.custom("TaskroomWidget-Text", size: 15, relativeTo: .subheadline)
    static let buttonHeight: CGFloat = 44
    static let buttonWidth: CGFloat = 240
    static let radius: CGFloat = 6
    static let radiusFloating: CGFloat = 12
    static let gap: CGFloat = 12
    static let padding: CGFloat = 16
    static let sectionGap: CGFloat = 24
}

/// Only visible if the first load takes a moment; otherwise it would just flicker.
struct LoadingView: View {
    @State private var visible = false

    var body: some View {
        ProgressView()
            .tint(Palette.inkMuted)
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

    var body: some View {
        VStack(spacing: MessageStyle.sectionGap) {
            VStack(spacing: MessageStyle.gap) {
                Text(Texts.unreachableTitle).font(MessageStyle.title).foregroundStyle(Palette.ink)
                Text(Texts.unreachableHint).font(MessageStyle.text).foregroundStyle(Palette.inkMuted)
            }
            .multilineTextAlignment(.center)
            VStack(spacing: MessageStyle.gap) {
                Button(action: tryAgain) {
                    // The label keeps its place, so the button does not change its size.
                    Text(Texts.tryAgain).opacity(busy ? 0 : 1)
                        .overlay { if busy { ProgressView().tint(Palette.onAccent) } }
                }
                .buttonStyle(MessageButton(fill: Palette.accent, ink: Palette.onAccent, line: Palette.accent))
                .disabled(busy)
                Button(Texts.openTailscale) { TailscaleApp.open() }
                    .buttonStyle(MessageButton(fill: Palette.surfaceRaised, ink: Palette.ink, line: Palette.lineStrong))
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
            .opacity(configuration.isPressed ? 0.7 : 1)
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
                VStack(alignment: .leading, spacing: 4) {
                    Text(Texts.expires(Format.dateTime(expires))).font(MessageStyle.title).foregroundStyle(Palette.ink)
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
        .shadow(color: .black.opacity(0.35), radius: 12, y: 8)
        .padding(.horizontal, MessageStyle.gap)
        .padding(.top, 4)
        .accessibilityHint(Texts.dismiss)
        .accessibilityIdentifier("expiry-notice")
    }
}
