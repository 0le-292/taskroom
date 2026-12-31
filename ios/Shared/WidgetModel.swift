import Foundation

enum WidgetContent: String { case today, inbox, inboxTeps }

/// Area filter; apart from `all`, the raw value is the value on the server.
enum WidgetArea: String { case all, work, personal, sideProjects = "side_projects" }

/// What one widget shows at one moment. Pure, so app and widget can both draw it.
struct WidgetModel {
    enum Mark: Equatable { case overdue, dueToday, star, progress(Int, Int) }

    struct Row: Identifiable {
        let id: String
        let title: String
        let mark: Mark?
        let link: DeepLink
    }

    let content: WidgetContent
    let tasks: [Row]
    /// The open ones, only for Inbox + TEPs.
    let teps: [Row]
    let inboxCount: Int
    /// Only set if the state is old enough to say so (spec M7, story 15).
    let asOf: String?
    let date: Date

    init(state: LastState, content: WidgetContent, area: WidgetArea, at date: Date) {
        let day = Format.day(date)
        let inbox = state.tasks.filter { area == .all || $0.area == area.rawValue }
        self.content = content
        self.date = date
        inboxCount = inbox.count
        let isOld = state.requestFailed == true || date >= state.date.addingTimeInterval(LastState.freshFor)
        asOf = isOld ? "\(Texts.asOf) \(Format.short(state.date, at: date))" : nil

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
            return Row(id: task.id, title: task.title, mark: mark, link: .task(task.id))
        }

        switch content {
        case .inbox, .inboxTeps:
            tasks = inbox.map(row)
        case .today:
            let overdue = inbox.filter(isOverdue).sorted { $0.dueDate < $1.dueDate }
            let due = inbox.filter(isDueToday)
            let marked = inbox.filter { isMarked($0) && !isOverdue($0) && !isDueToday($0) }
            tasks = (overdue + due + marked).map(row)
        }
        // Not narrowed by the area (spec M9, story 14).
        let open = content == .inboxTeps ? (state.teps ?? []).filter { $0.isOpen(at: date) } : []
        teps = open.map { Row(id: $0.id, title: $0.title, mark: nil, link: .teps) }
    }

    var isEmpty: Bool { tasks.isEmpty && teps.isEmpty }

    /// TEPs come first. They take at most half of the lines, and more only where the tasks leave some free
    /// (spec M9, story 12).
    func rows(fitting lines: Int) -> [Row] {
        let first = teps.prefix(max(lines / 2, lines - tasks.count))
        return Array(first) + tasks.prefix(lines - first.count)
    }

    func hidden(fitting lines: Int) -> Int { max(0, teps.count + tasks.count - lines) }
}
