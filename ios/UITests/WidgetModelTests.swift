import XCTest

/// What the widget shows, without a simulator screen: area, order, the change of the day and the age of the last
/// state (spec M7, stories 6 to 9, 15 and 16), and the TEPs above the tasks (spec M9, stories 11 to 15).
final class WidgetModelTests: XCTestCase {
    private func date(_ text: String) -> Date { ISO8601DateFormatter().date(from: text)! }

    private func model(
        _ tasks: [WidgetTask], _ content: WidgetContent = .today, _ area: WidgetArea = .all, loaded: String? = nil,
        failed: Bool = false, at now: String = "2026-12-24T14:30:00+01:00"
    ) -> WidgetModel {
        WidgetModel(
            state: LastState(date: date(loaded ?? now), tasks: tasks, requestFailed: failed), content: content,
            area: area, at: date(now))
    }

    private let tasks = [
        WidgetTask(id: "plain", title: "", area: "work"),
        WidgetTask(id: "marked", title: "", area: "personal", todayMark: "2026-12-24"),
        WidgetTask(id: "due", title: "", area: "side_projects", dueDate: "2026-12-24", todayMark: "2026-12-24"),
        WidgetTask(id: "late", title: "", area: "work", dueDate: "2026-12-23"),
        WidgetTask(id: "later", title: "", dueDate: "2026-12-25"),
        WidgetTask(id: "very-late", title: "", area: "work", dueDate: "2026-12-01"),
    ]

    func testTodayShowsEachTaskOnceInOrder() {
        let today = model(tasks)
        XCTAssertEqual(today.tasks.map(\.id), ["very-late", "late", "due", "marked"])
        XCTAssertEqual(today.tasks.map(\.mark), [.overdue, .overdue, .dueToday, .star])
        XCTAssertEqual(today.inboxCount, 6)
    }

    func testInboxKeepsTheOrderOfTheServer() {
        XCTAssertEqual(model(tasks, .inbox).tasks.map(\.id), tasks.map(\.id))
    }

    func testAreaFiltersRowsAndCount() {
        XCTAssertEqual(model(tasks, .today, .work).tasks.map(\.id), ["very-late", "late"])
        XCTAssertEqual(model(tasks, .inbox, .work).inboxCount, 3)
        XCTAssertEqual(model(tasks, .inbox, .personal).tasks.map(\.id), ["marked"])
        XCTAssertEqual(model(tasks, .inbox, .sideProjects).tasks.map(\.id), ["due"])
    }

    /// Midnight in Berlin, not in UTC.
    func testTheDayChangesWithoutANewState() {
        let before = model(tasks, loaded: "2026-12-24T23:50:00+01:00", at: "2026-12-24T23:59:00+01:00")
        XCTAssertEqual(before.tasks.map(\.id), ["very-late", "late", "due", "marked"])
        let after = model(tasks, loaded: "2026-12-24T23:50:00+01:00", at: "2026-12-25T00:00:00+01:00")
        XCTAssertEqual(after.tasks.map(\.id), ["very-late", "late", "due", "later"])
        XCTAssertEqual(after.tasks.map(\.mark), [.overdue, .overdue, .overdue, .dueToday])
    }

    func testAgeAppearsAfterAnHourOrAFailedRequest() {
        XCTAssertNil(model([], loaded: "2026-12-24T13:30:01+01:00").asOf)
        XCTAssertEqual(model([], loaded: "2026-12-24T13:30:00+01:00").asOf, "as of 13:30")
        XCTAssertEqual(model([], loaded: "2026-12-24T14:05:00+01:00", failed: true).asOf, "as of 14:05")
        XCTAssertEqual(model([], loaded: "2026-12-23T22:05:00+01:00").asOf, "as of 23.12. 22:05")
    }

    /// The update of the app must not lose the last state of the version before.
    func testLastStateOfAnEarlierVersionStaysReadable() throws {
        let earlier = Data(#"{"date":0,"tasks":[]}"#.utf8)
        XCTAssertNil(try JSONDecoder().decode(LastState.self, from: earlier).requestFailed)
    }

    // MARK: Inbox + TEPs

    /// 24.12.2026 is a Thursday.
    private let teps = [
        WidgetTep(id: "daily", title: "10 Minuten lesen", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]),
        WidgetTep(id: "thursday", title: "Dehnen", days: ["mon", "thu"], lastDone: "2026-12-21"),
        WidgetTep(id: "done", title: "Vokabeln", days: ["thu", "fri"], lastDone: "2026-12-24"),
        WidgetTep(id: "friday", title: "Pflanzen gießen", days: ["fri"], lastDone: "2026-12-18"),
    ]

    private func withTeps(
        _ teps: [WidgetTep]?, tasks: [WidgetTask] = [], _ content: WidgetContent = .inboxTeps,
        _ area: WidgetArea = .all, at now: String = "2026-12-24T14:30:00+01:00"
    ) -> WidgetModel {
        WidgetModel(
            state: LastState(date: date("2026-12-24T14:30:00+01:00"), tasks: tasks, teps: teps), content: content,
            area: area, at: date(now))
    }

    private func someTeps(_ count: Int) -> [WidgetTep] {
        (0..<count).map { WidgetTep(id: "tep\($0)", title: "", days: ["thu"]) }
    }

    private func someTasks(_ count: Int) -> [WidgetTask] { (0..<count).map { WidgetTask(id: "task\($0)", title: "") } }

    func testOnlyTepsThatAreStillOpenTodayCount() {
        let model = withTeps(teps, tasks: tasks)
        XCTAssertEqual(model.teps.map(\.id), ["daily", "thursday"])
        XCTAssertEqual(model.teps.map(\.title), ["10 Minuten lesen", "Dehnen"])
        XCTAssertEqual(model.teps.map(\.mark), [nil, nil])
        XCTAssertEqual(model.teps.map(\.link), [.teps, .teps])
        XCTAssertEqual(model.tasks.map(\.id), tasks.map(\.id))
        XCTAssertEqual(model.tasks.first?.link, .task("plain"))
        XCTAssertEqual(model.inboxCount, 6)
    }

    func testTodayAndInboxStayWithoutTeps() {
        for content in [WidgetContent.today, .inbox] {
            let model = withTeps(teps, tasks: tasks, content)
            XCTAssertTrue(model.teps.isEmpty)
            XCTAssertEqual(model.rows(fitting: 4).map(\.id), Array(model.tasks.map(\.id).prefix(4)))
        }
    }

    /// Midnight in Berlin, not in UTC, and days later still right.
    func testTepsFollowTheDayWithoutANewState() {
        func open(_ now: String) -> [String] { withTeps(teps, at: now).teps.map(\.id) }
        XCTAssertEqual(open("2026-12-24T23:59:59+01:00"), ["daily", "thursday"])
        XCTAssertEqual(open("2026-12-25T00:00:00+01:00"), ["daily", "done", "friday"])
        XCTAssertEqual(open("2026-12-26T09:00:00+01:00"), ["daily"])
        XCTAssertEqual(open("2026-12-28T09:00:00+01:00"), ["daily", "thursday"])
        XCTAssertEqual(open("2026-12-31T09:00:00+01:00"), ["daily", "thursday", "done"])
    }

    func testAreaDoesNotNarrowTeps() {
        let model = withTeps(teps, tasks: tasks, .inboxTeps, .personal)
        XCTAssertEqual(model.teps.map(\.id), ["daily", "thursday"])
        XCTAssertEqual(model.tasks.map(\.id), ["marked"])
        XCTAssertEqual(model.inboxCount, 1)
    }

    /// (TEPs, tasks, lines) and what is shown of both.
    func testTepsTakeAtMostHalfUnlessLinesStayFree() {
        let cases: [(Int, Int, Int, Int, Int)] = [
            (7, 12, 4, 2, 2), (7, 12, 10, 5, 5), (7, 12, 3, 1, 2), (1, 12, 4, 1, 3), (0, 12, 4, 0, 4),
            (7, 1, 4, 3, 1), (7, 3, 10, 7, 3), (7, 0, 4, 4, 0), (1, 1, 4, 1, 1), (0, 0, 4, 0, 0),
        ]
        for (tepCount, taskCount, lines, shownTeps, shownTasks) in cases {
            let model = withTeps(someTeps(tepCount), tasks: someTasks(taskCount))
            let expected = (0..<shownTeps).map { "tep\($0)" } + (0..<shownTasks).map { "task\($0)" }
            let what = "\(tepCount) TEPs, \(taskCount) tasks, \(lines) lines"
            XCTAssertEqual(model.rows(fitting: lines).map(\.id), expected, what)
            XCTAssertEqual(model.hidden(fitting: lines), tepCount + taskCount - shownTeps - shownTasks, what)
            XCTAssertEqual(model.isEmpty, tepCount + taskCount == 0, what)
        }
    }

    /// An earlier version of the app left no TEPs in the last state, and an older server sends none.
    func testWithoutTepsTheTasksStayReadable() throws {
        let task = #"{"id":"a","title":"A","area":"","dueDate":"","todayMark":"","checklistDone":0,"checklistTotal":0}"#
        let earlier = try JSONDecoder().decode(LastState.self, from: Data(#"{"date":0,"tasks":[\#(task)]}"#.utf8))
        XCTAssertNil(earlier.teps)
        let model = WidgetModel(state: earlier, content: .inboxTeps, area: .all, at: date("2026-12-24T14:30:00+01:00"))
        XCTAssertEqual(model.rows(fitting: 4).map(\.id), ["a"])
        XCTAssertNil(try TaskroomAPI.Answer.read(Data(#"{"inbox":[]}"#.utf8)).teps)
    }

    func testReadsTheAnswerOfTheServerAndKeepsIt() throws {
        let answer = try TaskroomAPI.Answer.read(Data(#"""
            {"inbox":[{"id":"a","title":"A","area":"work","due_date":"","today_mark":"","checklist_done":1,"checklist_total":2}],
             "teps":[{"id":"t","title":"Dehnen","days":["mon","thu"],"last_done":"2026-12-21"}]}
            """#.utf8))
        XCTAssertEqual(answer.teps, [WidgetTep(id: "t", title: "Dehnen", days: ["mon", "thu"], lastDone: "2026-12-21")])
        let state = LastState(date: .now, tasks: answer.inbox, teps: answer.teps)
        let kept = try JSONDecoder().decode(LastState.self, from: JSONEncoder().encode(state))
        XCTAssertEqual(kept.tasks, answer.inbox)
        XCTAssertEqual(kept.teps, answer.teps)
    }

    func testLinksLeadBack() {
        for link in [DeepLink.home, .teps, .task("abc123")] { XCTAssertEqual(DeepLink(link.url), link) }
        XCTAssertNil(DeepLink(URL(string: "taskroom://task/abc-123")!))
        XCTAssertNil(DeepLink(URL(string: "taskroom://unknown")!))
    }
}
