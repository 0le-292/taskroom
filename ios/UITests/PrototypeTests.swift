import XCTest

/// PROTOTYPE M7.1: runs in the simulator against a throwaway server (`ios/pruefen.sh`).
/// The simulator has neither SideStore nor Tailscale; it only proves that app and widget work together.
final class PrototypeTests: XCTestCase {
    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private var environment: [String: String] { ProcessInfo.processInfo.environment }

    override func setUp() { continueAfterFailure = false }

    override func tearDown() {
        if (testRun?.failureCount ?? 0) > 0 { shot("fehler") }
    }

    private func shot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func text(_ part: String, in root: XCUIApplication) -> XCUIElement {
        root.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    /// On a fresh simulator the first keyboard takes a while; typing before it is there fails.
    private func type(_ value: String, into field: XCUIElement) {
        field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 60), "no keyboard")
        sleep(1)
        // A slow simulator can drop a letter. Password fields show one dot per letter, so compare lengths.
        for _ in 1...3 {
            field.typeText(value)
            let typed = field.value as? String ?? ""
            if typed.count == value.count { return }
            print("Eingabe unvollständig: \(typed.count) statt \(value.count) Zeichen, neuer Versuch")
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: typed.count))
        }
        XCTFail("typing failed")
    }

    /// All sizes with the tasks of the confirmed design, to compare with it.
    func test0Design() {
        for (name, arguments) in [("0-design", ["-widget-gallery"]), ("0-design-large", ["-widget-gallery", "-large"])] {
            app.launchArguments = arguments
            app.launch()
            XCTAssertTrue(app.staticTexts["Inbox"].firstMatch.waitForExistence(timeout: 60)
                || app.staticTexts["Nothing for today"].exists)
            shot(name)
            app.terminate()
        }
    }

    /// With server: sign in, add the widget, see tasks in it, open one from it.
    func test1WidgetShowsTasksAndOpensOne() throws {
        app.launch()
        let email = app.webViews.textFields.firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 60))
        type(environment["TASKROOM_E2E_EMAIL"] ?? "", into: email)
        let password = app.webViews.secureTextFields.firstMatch
        type(environment["TASKROOM_E2E_PASSWORD"] ?? "", into: password)
        app.webViews.buttons["Sign in"].firstMatch.tap()

        let title = "Umzug planen"
        XCTAssertTrue(app.webViews.staticTexts[title].firstMatch.waitForExistence(timeout: 30))
        let notNow = springboard.buttons["Not Now"]
        if notNow.waitForExistence(timeout: 3) { notNow.tap() }
        shot("1-app")

        // The session must survive a restart.
        app.terminate()
        app.launch()
        XCTAssertTrue(app.webViews.staticTexts[title].firstMatch.waitForExistence(timeout: 30))

        addWidget()
        // Overdue comes first, so the widget has both loaded and sorted.
        let overdue = springboard.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", "overdue")).firstMatch
        XCTAssertTrue(overdue.waitForExistence(timeout: 90), springboard.debugDescription)
        shot("2-widget")

        let row = text(environment["TASKROOM_E2E_TASK"] ?? "", in: springboard)
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        // Only the page of a single task has the way back; its heading must be the tapped title.
        let back = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Back")).firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 30), app.debugDescription)
        // The title is a button named "Rename task"; the title itself shows up as value of its field.
        let rename = app.webViews.buttons["Rename task"].firstMatch
        XCTAssertTrue(rename.waitForExistence(timeout: 30), app.debugDescription)
        shot("3-task-from-widget")
        rename.tap()
        let field = app.webViews.descendants(matching: .any)
            .matching(NSPredicate(format: "value == %@", environment["TASKROOM_E2E_TASK"] ?? "")).firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 15), app.debugDescription)

        app.buttons["diagnostics-strip"].tap()
        XCTAssertTrue(app.staticTexts["Shared storage"].waitForExistence(timeout: 10))
        sleep(3)
        shot("4-diagnostics")
    }

    /// Edit Widget: switch from Today to Inbox. Blocked tasks must be missing there.
    func test1bInboxThroughEditWidget() throws {
        goToWidget(showing: "overdue")
        let widget = text("overdue", in: springboard)
        XCTAssertTrue(widget.waitForExistence(timeout: 20), springboard.debugDescription)
        widget.press(forDuration: 1.5)
        let edit = springboard.buttons["Edit Widget"]
        XCTAssertTrue(edit.waitForExistence(timeout: 10), springboard.debugDescription)
        edit.tap()
        sleep(3)
        shot("w4-edit")
        let content = springboard.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Today")).firstMatch
        XCTAssertTrue(content.waitForExistence(timeout: 10), springboard.debugDescription)
        content.tap()
        let inbox = springboard.buttons["Inbox"].firstMatch
        XCTAssertTrue(inbox.waitForExistence(timeout: 10), springboard.debugDescription)
        inbox.tap()
        sleep(1)
        goToWidget(showing: Self.firstInInbox)
        XCTAssertTrue(text(Self.firstInInbox, in: springboard).waitForExistence(timeout: 60), springboard.debugDescription)
        sleep(2)
        shot("2-widget-inbox")
        XCTAssertFalse(text("Werkbank aufstellen", in: springboard).exists, "Blocked task in the Inbox")
    }

    /// First sample task in the Inbox that is not Blocked (server/sample.go).
    private static let firstInInbox = "Inventarliste schreiben"

    /// Without server: the app says so, the widget keeps the last state.
    func test2WithoutServer() throws {
        app.launch()
        XCTAssertTrue(app.staticTexts["Can’t reach Taskroom"].waitForExistence(timeout: 60))
        shot("5-app-unreachable")
        app.buttons["diagnostics-strip"].tap()
        app.buttons["Reload widget"].tap()
        sleep(25)
        shot("6-diagnostics-unreachable")
        goToWidget(showing: Self.firstInInbox)
        shot("7-widget-last-state")
        XCTAssertTrue(text(Self.firstInInbox, in: springboard).exists, springboard.debugDescription)
        XCTAssertTrue(text("as of", in: springboard).exists, springboard.debugDescription)
    }

    /// The home button may lead to another page of the home screen than the one with the widget.
    private func goToWidget(showing part: String) {
        XCUIDevice.shared.press(.home)
        for _ in 1...3 {
            let widget = text(part, in: springboard)
            if widget.waitForExistence(timeout: 5), widget.isHittable { return }
            springboard.swipeLeft()
            sleep(1)
        }
    }

    private func addWidget() {
        XCUIDevice.shared.press(.home)
        sleep(2)
        // Press an empty spot until the home screen can be edited.
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 2.5)
        let edit = springboard.buttons["Edit"]
        if edit.waitForExistence(timeout: 5) {
            edit.tap()
            let add = springboard.buttons["Add Widget"]
            if add.waitForExistence(timeout: 5) { add.tap() }
        }
        shot("w1-gallery")
        let search = springboard.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 15), springboard.debugDescription)
        search.tap()
        search.typeText("Taskroom")
        sleep(3)
        shot("w2-search")
        let result = springboard.collectionViews.cells
            .matching(NSPredicate(format: "label CONTAINS %@", "Taskroom")).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 10), springboard.debugDescription)
        result.tap()
        sleep(2)
        // Small comes first; the medium widget is the next page.
        springboard.swipeLeft()
        sleep(2)
        shot("w3-preview")
        let confirm = springboard.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Add Widget")).firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 10), springboard.debugDescription)
        confirm.tap()
        sleep(2)
        let done = springboard.buttons["Done"]
        if done.waitForExistence(timeout: 3) { done.tap() } else { XCUIDevice.shared.press(.home) }
        sleep(2)
    }
}
