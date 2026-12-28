import SwiftUI
import WidgetKit

/// Sizes and fonts of the widget (DESIGN.md 9.1), measured on the confirmed design.
enum WidgetStyle {
    static let title = Font.custom("TaskroomWidget-Text", fixedSize: 14)
    static let heading = Font.custom("TaskroomWidget-Heading", fixedSize: 16)
    static let caption = Font.custom("TaskroomWidget-Text", fixedSize: 12)
    static let number = Font.custom("TaskroomWidget-Number", fixedSize: 32)
    static let tracking: CGFloat = 0.2
    static let padding: CGFloat = 16
    static let rowHeight: ClosedRange<CGFloat> = 25...29
    static let headerHeight: CGFloat = 20
    static let headerGap: CGFloat = 9
    static let countGap: CGFloat = 6
    static let dayColumn: CGFloat = 80
    static let circle: CGFloat = 16
    static let circleLine: CGFloat = 1.25
    static let circleGap: CGFloat = 10
    static let columnGap: CGFloat = 8
    static let lineGap: CGFloat = 3
    static let hintGap: CGFloat = 4
    static let star: CGFloat = 13
}

/// The surface of the widget: flat and almost black with a fine border. It lies in the content on purpose,
/// because iOS lightens its own container background to a grey gradient.
struct WidgetSurface<S: InsettableShape>: View {
    let shape: S

    var body: some View {
        shape.fill(Palette.surface).overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 1))
    }
}

/// The widget informs only. The circles belong to the look; a tap on a row, circle included, opens the task
/// (user, 26.12.2026).
struct WidgetContentView: View {
    let model: WidgetModel
    let family: WidgetFamily

    var body: some View {
        Group {
            switch (family, model.content) {
            case (.systemSmall, .today): smallToday
            case (.systemSmall, .inbox): smallInbox
            case (_, .today): today
            case (_, .inbox): inbox
            }
        }
        .foregroundStyle(Palette.ink)
        .lineLimit(1)
        .tracking(WidgetStyle.tracking)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var today: some View {
        HStack(alignment: .top, spacing: WidgetStyle.columnGap) {
            VStack(alignment: .leading, spacing: WidgetStyle.lineGap) {
                day
                Spacer(minLength: 0)
                if model.rows.count > limit { muted(Texts.more(model.rows.count - limit)) }
                asOf
            }
            .frame(width: WidgetStyle.dayColumn, alignment: .leading)
            if model.rows.isEmpty { nothingToday } else { list }
        }
    }

    private var inbox: some View {
        VStack(alignment: .leading, spacing: WidgetStyle.headerGap) {
            HStack(alignment: .firstTextBaseline, spacing: WidgetStyle.countGap) {
                Text(Texts.inbox).font(WidgetStyle.heading)
                muted("\(model.inboxCount)")
                Spacer(minLength: WidgetStyle.columnGap)
                asOf
            }
            .frame(height: WidgetStyle.headerHeight)
            if model.rows.isEmpty {
                Text(Texts.noTasks).font(WidgetStyle.title).foregroundStyle(Palette.inkMuted)
            } else {
                list
            }
        }
    }

    private var smallToday: some View {
        VStack(alignment: .leading, spacing: 0) {
            day
            Spacer(minLength: 0)
            if let first = model.rows.first {
                Text(first.task.title).font(WidgetStyle.title).minimumScaleFactor(0.9)
                if model.rows.count > 1 { muted("\(Texts.more(model.rows.count - 1)) \(Texts.today)").padding(.top, WidgetStyle.lineGap) }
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
            Text("\(model.inboxCount)").font(WidgetStyle.number)
            muted(Texts.tasks(model.inboxCount))
            asOf.padding(.top, WidgetStyle.lineGap)
        }
    }

    private var day: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(Format.weekday(model.date)).font(WidgetStyle.caption).foregroundStyle(Palette.accentText)
            Text(Format.dayNumber(model.date)).font(WidgetStyle.number)
        }
    }

    private var nothingToday: some View {
        VStack(alignment: .leading, spacing: WidgetStyle.hintGap) {
            Text(Texts.nothingToday).font(WidgetStyle.title)
            muted(Texts.inInbox(model.inboxCount))
        }
    }

    private var limit: Int { family == .systemLarge ? 10 : 4 }

    /// As many rows as fit, at an even height.
    private var list: some View {
        GeometryReader { space in
            let count = max(1, min(limit, Int(space.size.height / WidgetStyle.rowHeight.lowerBound)))
            let height = min(space.size.height / CGFloat(count), WidgetStyle.rowHeight.upperBound)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(model.rows.prefix(count)) { row in
                    Link(destination: DeepLink.task(row.task.id).url) { line(row).frame(height: height) }
                }
            }
        }
    }

    private func line(_ row: WidgetModel.Row) -> some View {
        HStack(spacing: WidgetStyle.columnGap) {
            HStack(spacing: WidgetStyle.circleGap) {
                Circle()
                    .strokeBorder(Palette.inkMuted, lineWidth: WidgetStyle.circleLine)
                    .frame(width: WidgetStyle.circle, height: WidgetStyle.circle)
                    .accessibilityHidden(true)
                Text(row.task.title).font(WidgetStyle.title).truncationMode(.tail)
            }
            Spacer(minLength: 0)
            mark(row.mark).fixedSize()
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder private func mark(_ mark: WidgetModel.Mark?) -> some View {
        switch mark {
        case .overdue: Text(Texts.overdue).font(WidgetStyle.caption).foregroundStyle(Palette.danger)
        case .dueToday: Text(Texts.dueToday).font(WidgetStyle.caption).foregroundStyle(Palette.accentText)
        case .star:
            Image(systemName: "star").font(.system(size: WidgetStyle.star)).foregroundStyle(Palette.accentText)
                .accessibilityLabel(Texts.todayMark)
        case .progress(let done, let total): muted("\(done)/\(total)")
        case nil: EmptyView()
        }
    }

    @ViewBuilder private var asOf: some View {
        if let text = model.asOf { muted(text).minimumScaleFactor(0.8) }
    }

    private func muted(_ text: String) -> Text {
        Text(text).font(WidgetStyle.caption).foregroundColor(Palette.inkMuted)
    }
}
