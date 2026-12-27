import XCTest

/// What the widget shows, without a simulator screen: area, order, the change of the day and the age of the last
/// state (spec M7, stories 6 to 9, 15 and 16).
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
        XCTAssertEqual(today.rows.map(\.id), ["very-late", "late", "due", "marked"])
        XCTAssertEqual(today.rows.map(\.mark), [.overdue, .overdue, .dueToday, .star])
        XCTAssertEqual(today.inboxCount, 6)
    }

    func testInboxKeepsTheOrderOfTheServer() {
        XCTAssertEqual(model(tasks, .inbox).rows.map(\.id), tasks.map(\.id))
    }

    func testAreaFiltersRowsAndCount() {
        XCTAssertEqual(model(tasks, .today, .work).rows.map(\.id), ["very-late", "late"])
        XCTAssertEqual(model(tasks, .inbox, .work).inboxCount, 3)
        XCTAssertEqual(model(tasks, .inbox, .personal).rows.map(\.id), ["marked"])
        XCTAssertEqual(model(tasks, .inbox, .sideProjects).rows.map(\.id), ["due"])
    }

    /// Midnight in Berlin, not in UTC.
    func testTheDayChangesWithoutANewState() {
        let before = model(tasks, loaded: "2026-12-24T23:50:00+01:00", at: "2026-12-24T23:59:00+01:00")
        XCTAssertEqual(before.rows.map(\.id), ["very-late", "late", "due", "marked"])
        let after = model(tasks, loaded: "2026-12-24T23:50:00+01:00", at: "2026-12-25T00:00:00+01:00")
        XCTAssertEqual(after.rows.map(\.id), ["very-late", "late", "due", "later"])
        XCTAssertEqual(after.rows.map(\.mark), [.overdue, .overdue, .overdue, .dueToday])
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
}
