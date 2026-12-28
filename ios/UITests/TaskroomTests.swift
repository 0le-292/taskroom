import XCTest

/// Runs in the simulator against a throwaway server (`ios/pruefen.sh`), in the order of the names: Each test
/// builds on the app and the widget the previous one left behind. The simulator has neither SideStore nor
/// Tailscale.
final class TaskroomTests: XCTestCase {
    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private var environment: [String: String] { ProcessInfo.processInfo.environment }

    override func setUp() { continueAfterFailure = false }

    override func tearDown() {
        if (testRun?.failureCount ?? 0) > 0 { shot("fehler-\(name.filter(\.isNumber))") }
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

    /// Lets the script on the Mac do something to the server and waits until it is done. Apps in the simulator can
    /// write to the disk of the Mac.
    private func ask(_ wish: String) {
        let file = (environment["TASKROOM_E2E_WISHES"] ?? "") + "/" + wish
        XCTAssertTrue(FileManager.default.createFile(atPath: file, contents: nil), "cannot write \(file)")
        let done = expectation(for: NSPredicate { _, _ in FileManager.default.fileExists(atPath: file + ".fertig") }, evaluatedWith: nil)
        wait(for: [done], timeout: 60)
        try? FileManager.default.removeItem(atPath: file + ".fertig")
    }

    private func waitUntilGone(_ element: XCUIElement, _ timeout: TimeInterval = 30) {
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: element)
        wait(for: [gone], timeout: timeout)
    }

    private func launch(_ arguments: [String] = []) {
        app.launchArguments = arguments
        app.launch()
    }

    /// Any task in the list proves that the page is there.
    private var list: XCUIElement { app.webViews.staticTexts["Umzug planen"].firstMatch }
    private var unreachable: XCUIElement { app.staticTexts["Can’t reach Taskroom"] }
    private var titleField: XCUIElement { app.webViews.textFields["Title"].firstMatch }
    /// Only in the second version that `pruefen.sh` prepares.
    private var newVersion: XCUIElement { app.webViews.staticTexts["Neue Testfassung"].firstMatch }

    private func startCapture(_ text: String) {
        app.webViews.buttons["New task"].firstMatch.tap()
        XCTAssertTrue(titleField.waitForExistence(timeout: 15), app.debugDescription)
        type(text, into: titleField)
    }

    /// All sizes with the tasks of the confirmed design, to compare with it.
    func test1Design() {
        for (name, arguments) in [("1-design", ["-widget-gallery"]), ("1-design-large", ["-widget-gallery", "-large"])] {
            launch(arguments)
            XCTAssertTrue(app.staticTexts["Inbox"].firstMatch.waitForExistence(timeout: 60)
                || app.staticTexts["Nothing for today"].exists)
            shot(name)
            app.terminate()
        }
    }

    /// Sign in, restart, add the widget, see tasks in it, open exactly one from it.
    func test2SignInAndWidget() {
        launch()
        let email = app.webViews.textFields.firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 60))
        type(environment["TASKROOM_E2E_EMAIL"] ?? "", into: email)
        type(environment["TASKROOM_E2E_PASSWORD"] ?? "", into: app.webViews.secureTextFields.firstMatch)
        app.webViews.buttons["Sign in"].firstMatch.tap()
        XCTAssertTrue(list.waitForExistence(timeout: 30))
        let notNow = springboard.buttons["Not Now"]
        if notNow.waitForExistence(timeout: 3) { notNow.tap() }
        shot("2-app")
        // Nothing under the clock or the camera.
        XCTAssertGreaterThan(app.webViews.firstMatch.frame.minY, 40)

        // The session must survive a restart.
        app.terminate()
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 30))

        // A long press offers no menu for links.
        list.press(forDuration: 2)
        sleep(1)
        shot("2-long-press")
        for entry in ["Open Link", "Copy Link", "Share…", "Share"] {
            XCTAssertFalse(app.buttons[entry].exists, "\(entry) after a long press")
        }

        addWidget()
        // Overdue comes first, so the widget has both loaded and sorted.
        XCTAssertTrue(text("overdue", in: springboard).waitForExistence(timeout: 90), springboard.debugDescription)
        shot("2-widget")

        // Once while the app is in the background, once while it is closed.
        let task = environment["TASKROOM_E2E_TASK"] ?? ""
        for name in ["2-task", "2-task-after-start"] {
            goToWidget(showing: task)
            text(task, in: springboard).tap()
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
            let title = app.webViews.buttons["Rename “\(task)”"].firstMatch
            XCTAssertTrue(title.waitForExistence(timeout: 30), app.debugDescription)
            shot(name)
            app.terminate()
        }
    }

    /// Edit Widget: switch from Today to Inbox and to one area and back. Blocked tasks must be missing in the Inbox.
    func test3EditWidget() {
        choose("Inbox", for: "Today", inWidgetShowing: "overdue")
        goToWidget(showing: Self.firstInInbox)
        XCTAssertTrue(text(Self.firstInInbox, in: springboard).waitForExistence(timeout: 60), springboard.debugDescription)
        sleep(2)
        shot("3-widget-inbox")
        XCTAssertFalse(text("Werkbank aufstellen", in: springboard).exists, "Blocked task in the Inbox")

        choose("Personal", for: "All", inWidgetShowing: Self.firstInInbox)
        goToWidget(showing: Self.personal)
        XCTAssertTrue(text(Self.personal, in: springboard).waitForExistence(timeout: 60), springboard.debugDescription)
        sleep(2)
        shot("3-widget-personal")
        XCTAssertFalse(text(Self.firstInInbox, in: springboard).exists, "Task of another area")

        choose("All", for: "Personal", inWidgetShowing: Self.personal)
        goToWidget(showing: Self.firstInInbox)
        XCTAssertTrue(text(Self.firstInInbox, in: springboard).waitForExistence(timeout: 60), springboard.debugDescription)
    }

    private func choose(_ value: String, for current: String, inWidgetShowing part: String) {
        goToWidget(showing: part)
        let widget = text(part, in: springboard)
        XCTAssertTrue(widget.waitForExistence(timeout: 20), springboard.debugDescription)
        widget.press(forDuration: 1.5)
        let edit = springboard.buttons["Edit Widget"]
        XCTAssertTrue(edit.waitForExistence(timeout: 10), springboard.debugDescription)
        edit.tap()
        // iOS starts the widget for the choices; on a slow machine that takes more than ten seconds.
        let setting = springboard.buttons.matching(NSPredicate(format: "label CONTAINS %@", current)).firstMatch
        XCTAssertTrue(setting.waitForExistence(timeout: 60), springboard.debugDescription)
        shot("w4-edit-\(value)")
        setting.tap()
        let choice = springboard.buttons[value].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 30), springboard.debugDescription)
        choice.tap()
        sleep(1)
    }

    /// A sample task in the area Personal (server/sample.go).
    private static let personal = "Umzugskartons besorgen"

    /// First sample task in the Inbox that is not Blocked (server/sample.go).
    private static let firstInInbox = "Inventarliste schreiben"

    /// A new version on the server appears on coming back, but never at the cost of text that was started.
    func test4NewVersion() {
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        XCTAssertFalse(newVersion.exists)
        XCUIDevice.shared.press(.home)
        ask("neue-fassung")
        app.activate()
        XCTAssertTrue(newVersion.waitForExistence(timeout: 30), app.debugDescription)
        shot("4-new-version")

        startCapture("Angefangen")
        XCUIDevice.shared.press(.home)
        ask("alte-fassung")
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        sleep(10)
        shot("4-text-kept")
        XCTAssertEqual(titleField.value as? String, "Angefangen")

        titleField.tap()
        titleField.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "Angefangen".count))
        XCUIDevice.shared.press(.home)
        sleep(1)
        app.activate()
        // Loading the other version closes the dialog.
        waitUntilGone(titleField)
        XCTAssertTrue(list.waitForExistence(timeout: 30))
        XCTAssertFalse(newVersion.exists)
    }

    /// Three days before the signature ends nothing, two days before the notice, and only once a day.
    func test5ExpiryNotice() {
        let notice = app.buttons["expiry-notice"]
        func launch(daysLeft: Int) {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = TimeZone(identifier: "Europe/Berlin")!
            let end = calendar.date(byAdding: .day, value: daysLeft, to: .now)!
            self.launch(["-signed-until", ISO8601DateFormatter().string(from: end)])
            XCTAssertTrue(list.waitForExistence(timeout: 60))
            sleep(2)
        }
        // Whoever still opens the app after the end has refreshed it.
        launch(daysLeft: -1)
        XCTAssertFalse(notice.exists, "Notice with a date in the past")
        launch(daysLeft: 3)
        XCTAssertFalse(notice.exists, "Notice three days before")
        launch(daysLeft: 2)
        XCTAssertTrue(notice.exists, app.debugDescription)
        shot("5-expiry")
        notice.tap()
        waitUntilGone(notice, 5)
        launch(daysLeft: 2)
        XCTAssertFalse(notice.exists, "Notice twice on the same day")
    }

    /// The connection is lost while the app is in the background: message, last state in the widget, and the way
    /// back without a tap and without losing text.
    func test6ConnectionLost() {
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        startCapture("Angefangen")
        XCUIDevice.shared.press(.home)
        ask("server-aus")
        app.activate()
        XCTAssertTrue(unreachable.waitForExistence(timeout: 60), app.debugDescription)
        XCTAssertTrue(app.buttons["Try again"].exists)
        shot("6-unreachable")

        // No Tailscale here, so the next link takes over. The button must lead somewhere in any case.
        app.buttons["Open Tailscale"].tap()
        let left = expectation(for: NSPredicate { [app] _, _ in app.state != .runningForeground }, evaluatedWith: nil)
        wait(for: [left], timeout: 20)
        sleep(3)
        shot("6-after-open-tailscale")

        goToWidget(showing: Self.firstInInbox)
        XCTAssertTrue(text("as of", in: springboard).waitForExistence(timeout: 60), springboard.debugDescription)
        XCTAssertTrue(text(Self.firstInInbox, in: springboard).exists, springboard.debugDescription)
        shot("6-widget-last-state")

        ask("server-an")
        app.activate()
        waitUntilGone(unreachable, 60)
        XCTAssertEqual(titleField.value as? String, "Angefangen")
        shot("6-back")
    }

    /// Opened without a connection.
    func test7StartWithoutConnection() {
        app.terminate()
        ask("server-aus")
        launch()
        XCTAssertTrue(unreachable.waitForExistence(timeout: 60))
        XCTAssertTrue(app.buttons["Open Tailscale"].exists)
        ask("server-an")
        app.buttons["Try again"].tap()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        XCTAssertFalse(unreachable.exists)

        // The start page arrives, its files do not: a message instead of an empty screen.
        app.terminate()
        ask("ohne-dateien")
        launch()
        XCTAssertTrue(unreachable.waitForExistence(timeout: 60), app.debugDescription)
        ask("alte-fassung")
        app.buttons["Try again"].tap()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
    }

    /// The server no longer accepts the session.
    func test8SessionEnded() {
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        goToWidget(showing: Self.firstInInbox)
        app.activate()
        ask("abmelden")
        goToWidget(showing: "Open Taskroom to sign in")
        XCTAssertTrue(text("Open Taskroom to sign in", in: springboard).waitForExistence(timeout: 90), springboard.debugDescription)
        shot("8-widget-signed-out")
        XCTAssertFalse(text(Self.firstInInbox, in: springboard).exists)
        app.activate()
        XCTAssertTrue(app.webViews.buttons["Sign in"].firstMatch.waitForExistence(timeout: 30), app.debugDescription)
        shot("8-app-signed-out")
    }

    /// The home button may lead to another page of the home screen than the one with the widget. iOS also takes its
    /// time to draw a widget anew, so look at every page more than once and never stay on the last one.
    private func goToWidget(showing part: String) {
        for _ in 1...4 {
            // From any other page, the home button leads to the first one.
            XCUIDevice.shared.press(.home)
            for _ in 1...3 {
                let widget = text(part, in: springboard)
                if widget.waitForExistence(timeout: 8), widget.isHittable { return }
                springboard.swipeLeft()
                sleep(1)
            }
        }
        XCUIDevice.shared.press(.home)
        sleep(1)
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
