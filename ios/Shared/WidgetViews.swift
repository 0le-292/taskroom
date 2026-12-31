import SwiftUI
import WidgetKit

/// Sizes and fonts of the widget (DESIGN.md 9.1), measured on the confirmed design.
enum WidgetStyle {
    static let title = Font.custom("Taskroom-Medium", fixedSize: 14)
    static let heading = Font.custom("Taskroom-Semibold", fixedSize: 16)
    static let caption = Font.custom("Taskroom-Regular", fixedSize: 12)
    static let mark = Font.custom("Taskroom-Medium", fixedSize: 12)
    static let number = Font.custom("Taskroom-Semibold", fixedSize: 32)
    static let numberTracking: CGFloat = -0.64
    static let padding: CGFloat = 16
    static let rowMinimum: CGFloat = 25
    static let rowMedium: CGFloat = 28
    static let rowLarge: CGFloat = 31
    static let headerHeight: CGFloat = 20
    static let headerGap: CGFloat = 8
    static let countGap: CGFloat = 6
    static let dayColumn: CGFloat = 80
    static let check: CGFloat = 16
    static let checkRadius: CGFloat = 5
    static let checkLine: CGFloat = 1.5
    static let checkGap: CGFloat = 10
    static let columnGap: CGFloat = 8
    static let lineGap: CGFloat = 3
    static let hintGap: CGFloat = 4
    static let star: CGFloat = 13
    static let overdueHeight: CGFloat = 18
    static let overduePadding: CGFloat = 6
    static let overdueRadius: CGFloat = 6
}

/// The surface of the widget: flat with a fine border. It lies in the content on purpose,
/// because iOS lightens its own container background to a grey gradient.
struct WidgetSurface<S: InsettableShape>: View {
    let shape: S
    @Environment(\.palette) private var palette

    var body: some View {
        shape.fill(palette.surface).overlay(shape.strokeBorder(palette.lineStrong, lineWidth: 1))
    }
}

/// The widget informs only. The boxes belong to the look; a tap on a row, box included, opens the task
/// (user, 26.12.2026).
struct WidgetContentView: View {
    let model: WidgetModel
    let family: WidgetFamily
    @Environment(\.palette) private var palette
    @Environment(\.widgetRenderingMode) private var renderingMode

    var body: some View {
        Group {
            switch (family, model.content) {
            case (.systemSmall, .today): smallToday
            case (.systemSmall, .inbox), (.systemSmall, .inboxTeps): smallInbox
            case (_, .today): today
            case (_, .inbox), (_, .inboxTeps): inbox
            }
        }
        .foregroundStyle(palette.ink)
        .lineLimit(1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var today: some View {
        HStack(alignment: .top, spacing: WidgetStyle.columnGap) {
            VStack(alignment: .leading, spacing: WidgetStyle.lineGap) {
                day
                Spacer(minLength: 0)
                if model.tasks.count > limit { muted(Texts.more(model.tasks.count - limit)) }
                asOf
            }
            .frame(width: WidgetStyle.dayColumn, alignment: .leading)
            if model.isEmpty { nothingToday } else { list }
        }
    }

    private var inbox: some View {
        GeometryReader { space in
            let count = lines(in: space.size.height - WidgetStyle.headerHeight - WidgetStyle.headerGap)
            VStack(alignment: .leading, spacing: WidgetStyle.headerGap) {
                HStack(alignment: .firstTextBaseline, spacing: WidgetStyle.countGap) {
                    Text(Texts.inbox).font(WidgetStyle.heading)
                    muted("\(model.inboxCount)")
                    Spacer(minLength: WidgetStyle.columnGap)
                    // The number beside Inbox counts only tasks, so nothing else would tell of a TEP that does not fit.
                    if model.content == .inboxTeps, model.hidden(fitting: count) > 0 {
                        muted(Texts.more(model.hidden(fitting: count)))
                            .padding(.trailing, model.asOf == nil ? 0 : WidgetStyle.columnGap)
                    }
                    asOf
                }
                .frame(height: WidgetStyle.headerHeight)
                if model.isEmpty {
                    Text(Texts.noTasks).font(WidgetStyle.title).foregroundStyle(palette.inkSecondary)
                } else {
                    list
                }
            }
        }
    }

    private var smallToday: some View {
        VStack(alignment: .leading, spacing: 0) {
            day
            Spacer(minLength: 0)
            if let first = model.tasks.first {
                Text(first.title).font(WidgetStyle.title).minimumScaleFactor(0.9)
                if model.tasks.count > 1 { muted("\(Texts.more(model.tasks.count - 1)) \(Texts.today)").padding(.top, WidgetStyle.lineGap) }
            } else {
                Text(Texts.nothingToday).font(WidgetStyle.title).minimumScaleFactor(0.8)
                muted(Texts.inInbox(model.inboxCount)).padding(.top, WidgetStyle.lineGap)
            }
            asOf.padding(.top, WidgetStyle.lineGap)
        }
    }

    private var smallInbox: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(Texts.inbox).font(WidgetStyle.heading)
            Spacer(minLength: 0)
            number("\(model.inboxCount)")
            muted(Texts.tasks(model.inboxCount))
            if !model.teps.isEmpty { muted(Texts.tepsOpen(model.teps.count)).padding(.top, WidgetStyle.lineGap) }
            asOf.padding(.top, WidgetStyle.lineGap)
        }
    }

    private var day: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(Format.weekday(model.date)).font(WidgetStyle.mark).foregroundStyle(palette.accentText)
            number(Format.dayNumber(model.date))
        }
    }

    private var nothingToday: some View {
        VStack(alignment: .leading, spacing: WidgetStyle.hintGap) {
            Text(Texts.nothingToday).font(WidgetStyle.title)
            muted(Texts.inInbox(model.inboxCount))
        }
    }

    private var limit: Int { family == .systemLarge ? 10 : 4 }
    private var rowMaximum: CGFloat { family == .systemLarge ? WidgetStyle.rowLarge : WidgetStyle.rowMedium }

    private func lines(in height: CGFloat) -> Int { max(1, min(limit, Int(height / WidgetStyle.rowMinimum))) }

    /// As many rows as fit, at an even height.
    private var list: some View {
        GeometryReader { space in
            let count = lines(in: space.size.height)
            let height = min(space.size.height / CGFloat(count), rowMaximum)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(model.rows(fitting: count)) { row in
                    Link(destination: row.link.url) { line(row).frame(height: height) }
                }
            }
        }
    }

    private func line(_ row: WidgetModel.Row) -> some View {
        HStack(spacing: WidgetStyle.columnGap) {
            HStack(spacing: WidgetStyle.checkGap) {
                box
                Text(row.title).font(WidgetStyle.title).truncationMode(.tail)
            }
            Spacer(minLength: 0)
            mark(row.mark).fixedSize()
        }
        .contentShape(Rectangle())
    }

    /// In the clear and tinted looks iOS paints every surface in the same color as the text on it, so there the
    /// outline has to do.
    private var hasSurfaces: Bool { renderingMode == .fullColor }

    private var box: some View {
        let shape = RoundedRectangle(cornerRadius: WidgetStyle.checkRadius)
        return shape.strokeBorder(palette.inkMuted, lineWidth: WidgetStyle.checkLine)
            .background { if hasSurfaces { shape.fill(palette.surfaceRaised) } }
            .frame(width: WidgetStyle.check, height: WidgetStyle.check)
            .accessibilityHidden(true)
    }

    private var overdue: some View {
        let shape = RoundedRectangle(cornerRadius: WidgetStyle.overdueRadius)
        return Text(Texts.overdue).font(WidgetStyle.mark).foregroundStyle(palette.danger)
            .padding(.horizontal, WidgetStyle.overduePadding)
            .frame(height: WidgetStyle.overdueHeight)
            .background {
                if hasSurfaces { shape.fill(palette.dangerSoft) } else { shape.strokeBorder(palette.danger, lineWidth: 1) }
            }
    }

    @ViewBuilder private func mark(_ mark: WidgetModel.Mark?) -> some View {
        switch mark {
        case .overdue: overdue
        case .dueToday: Text(Texts.dueToday).font(WidgetStyle.mark).foregroundStyle(palette.accentText)
        case .star:
            Image(systemName: "star.fill").font(.system(size: WidgetStyle.star)).foregroundStyle(palette.accent)
                .accessibilityLabel(Texts.todayMark)
        case .progress(let done, let total): muted("\(done)/\(total)")
        case nil: EmptyView()
        }
    }

    @ViewBuilder private var asOf: some View {
        if let text = model.asOf { muted(text).minimumScaleFactor(0.8) }
    }

    private func muted(_ text: String) -> Text {
        Text(text).font(WidgetStyle.caption).foregroundColor(palette.inkSecondary)
    }

    private func number(_ text: String) -> Text {
        Text(text).font(WidgetStyle.number).tracking(WidgetStyle.numberTracking)
    }
}
