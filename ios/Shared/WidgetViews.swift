import SwiftUI
import WidgetKit

/// Sizes and fonts of the widget (DESIGN.md 9.1), measured on the confirmed design.
enum WidgetStyle {
    static let title = Font.custom("InstrumentSans-Regular", fixedSize: 14)
    static let heading = Font.custom("InstrumentSans-Medium", fixedSize: 14)
    static let caption = Font.custom("InstrumentSans-Regular", fixedSize: 12)
    static let number = Font.custom("InstrumentSans-Medium", fixedSize: 32)
    static let rowHeight: CGFloat = 27
    static let dayColumn: CGFloat = 80
    static let star: CGFloat = 13

    static func rows(_ family: WidgetFamily, _ content: WidgetContent) -> Int {
        switch (family, content) {
        case (.systemLarge, _): return 10
        case (_, .inbox): return 3
        default: return 4
        }
    }
}

/// The widget informs only: no circles, no buttons, no plus.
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
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var today: some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                day
                Spacer(minLength: 0)
                asOf
            }
            .frame(width: WidgetStyle.dayColumn, alignment: .leading)
            if model.rows.isEmpty { nothingToday } else { list }
        }
    }

    private var inbox: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(Texts.inbox).font(WidgetStyle.heading)
                Text("\(model.inboxCount)").font(WidgetStyle.caption).foregroundStyle(Palette.inkMuted)
                Spacer(minLength: 8)
                asOf
            }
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
                Text(first.task.title).font(WidgetStyle.title)
                if model.rows.count > 1 { muted("\(Texts.more(model.rows.count - 1)) \(Texts.today)").padding(.top, 3) }
            } else {
                Text(Texts.nothingToday).font(WidgetStyle.title).minimumScaleFactor(0.8)
                muted(Texts.inInbox(model.inboxCount)).padding(.top, 3)
            }
            asOf.padding(.top, 3)
        }
    }

    private var smallInbox: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(Texts.inbox).font(WidgetStyle.heading)
            Spacer(minLength: 0)
            Text("\(model.inboxCount)").font(WidgetStyle.number)
            muted(Texts.tasks(model.inboxCount))
            asOf.padding(.top, 3)
        }
    }

    private var day: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(Format.weekday(model.date)).font(WidgetStyle.caption).foregroundStyle(Palette.accentText)
            Text(Format.dayNumber(model.date)).font(WidgetStyle.number)
        }
    }

    private var nothingToday: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(Texts.nothingToday).font(WidgetStyle.title)
            muted(Texts.inInbox(model.inboxCount))
        }
    }

    private var list: some View {
        let limit = WidgetStyle.rows(family, model.content)
        let hidden = model.rows.count - limit
        return VStack(alignment: .leading, spacing: 0) {
            ForEach(model.rows.prefix(limit)) { row in
                Link(destination: DeepLink.task(row.task.id).url) { line(row) }
            }
            if hidden > 0 { muted(Texts.more(hidden)).padding(.top, 3) }
        }
    }

    private func line(_ row: WidgetModel.Row) -> some View {
        HStack(spacing: 8) {
            Text(row.task.title).font(WidgetStyle.title).truncationMode(.tail)
            Spacer(minLength: 0)
            mark(row.mark).fixedSize()
        }
        .frame(height: WidgetStyle.rowHeight)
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
