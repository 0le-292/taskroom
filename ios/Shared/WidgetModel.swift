import Foundation

enum WidgetContent: String { case today, inbox }

/// Area filter; apart from `all`, the raw value is the value on the server.
enum WidgetArea: String { case all, work, personal, sideProjects = "side_projects" }

/// What one widget shows at one moment. Pure, so app and widget can both draw it.
struct WidgetModel {
    enum Mark: Equatable { case overdue, dueToday, star, progress(Int, Int) }

    struct Row: Identifiable {
        let task: WidgetTask
        let mark: Mark?
        var id: String { task.id }
    }

    let content: WidgetContent
    let rows: [Row]
    let inboxCount: Int
    /// Only set if the state is old enough to say so (spec M7, story 15).
    let asOf: String?
    let date: Date

    /// `failed`: the last request did not succeed.
    init(state: LastState, failed: Bool, content: WidgetContent, area: WidgetArea, at date: Date) {
        let day = Format.day(date)
        let inbox = state.tasks.filter { area == .all || $0.area == area.rawValue }
        self.content = content
        self.date = date
        inboxCount = inbox.count
        asOf = failed || date >= state.date.addingTimeInterval(LastState.freshFor) ? "\(Texts.asOf) \(Format.short(state.date, at: date))" : nil

        // The day is compared here and not on the server, so it stays right after midnight (story 16).
        func isOverdue(_ task: WidgetTask) -> Bool { !task.dueDate.isEmpty && task.dueDate < day }
        func isDueToday(_ task: WidgetTask) -> Bool { task.dueDate == day }
        func isMarked(_ task: WidgetTask) -> Bool { task.todayMark == day }
        func row(_ task: WidgetTask) -> Row {
            let mark: Mark?
            if isOverdue(task) { mark = .overdue }
            else if isDueToday(task) { mark = .dueToday }
            else if isMarked(task) { mark = .star }
            else if task.checklistTotal > 0 { mark = .progress(task.checklistDone, task.checklistTotal) }
            else { mark = nil }
            return Row(task: task, mark: mark)
        }

        switch content {
        case .inbox:
            rows = inbox.map(row)
        case .today:
            let overdue = inbox.filter(isOverdue).sorted { $0.dueDate < $1.dueDate }
            let due = inbox.filter(isDueToday)
            let marked = inbox.filter { isMarked($0) && !isOverdue($0) && !isDueToday($0) }
            rows = (overdue + due + marked).map(row)
        }
    }
}
