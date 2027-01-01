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
        // A busy simulator once took more than a minute just to switch between light and dark.
        wait(for: [done], timeout: 180)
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

    // The surfaces and accent colors of `Palette`, for `share`.
    private static let light: UInt32 = 0xFFFFFF, dark: UInt32 = 0x161616
    private static let rustLight: UInt32 = 0xB4522B, blueLight: UInt32 = 0x2A5FCB, blueDark: UInt32 = 0x82A8F5

    /// How much of the screen has this color, from 0 to 1.
    private func share(of color: UInt32) -> Double {
        guard let image = XCUIScreen.main.screenshot().image.cgImage else { return 0 }
        let width = image.width / 3, height = image.height / 3
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        pixels.withUnsafeMutableBytes { memory in
            let context = CGContext(
                data: memory.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            context?.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        let wanted = [16, 8, 0].map { Int((color >> UInt32($0)) & 0xFF) }
        let hits = stride(from: 0, to: pixels.count, by: 4).filter { start in
            (0..<3).allSatisfy { abs(Int(pixels[start + $0]) - wanted[$0]) <= 4 }
        }
        return Double(hits.count) / Double(width * height)
    }

    /// iOS fades from one look to the next and draws widgets when it likes, so look more than once.
    private func waitForColor(_ color: UInt32, atLeast wanted: Double, _ what: String) {
        var found = 0.0
        for _ in 1...30 {
            found = share(of: color)
            if found >= wanted { return }
            sleep(1)
        }
        shot("falsche-farbe")
        XCTFail("\(what): \(String(color, radix: 16)) covers only \(found)")
    }

    private func appIs(_ surface: UInt32, _ what: String) { waitForColor(surface, atLeast: 0.4, what) }

    private func widgetIs(_ surface: UInt32, _ what: String) {
        goToWidget(showing: "Overdue")
        waitForColor(surface, atLeast: 0.05, what)
    }

    private func setDevice(dark: Bool) {
        ask(dark ? "geraet-dunkel" : "geraet-hell")
        sleep(2)
    }

    /// Before Taskroom has loaded even once: the default look, whatever the device shows.
    func test0FirstStartWithoutConnection() {
        addTeardownBlock { self.setDevice(dark: false) }
        setDevice(dark: true)
        ask("server-aus")
        launch()
        XCTAssertTrue(unreachable.waitForExistence(timeout: 120), app.debugDescription)
        appIs(Self.light, "message before the first load")
        waitForColor(Self.rustLight, atLeast: 0.01, "main button")
        shot("0-first-start")
        ask("server-an")
        app.buttons["Try again"].tap()
        XCTAssertTrue(app.webViews.buttons["Sign in"].firstMatch.waitForExistence(timeout: 60))
        app.terminate()
    }

    /// All sizes with the tasks of the confirmed design, to compare with it.
    func test1Design() {
        let looks: [(String, [String])] = [
            ("light", []), ("dark", ["-appearance", "dark"]), ("light-blue", ["-accentColor", "blue"]),
            ("dark-blue", ["-appearance", "dark", "-accentColor", "blue"]),
        ]
        for (name, look) in looks {
            for size in name.hasSuffix("blue") ? [""] : ["", "-large"] {
                launch(["-widget-gallery"] + look + (size.isEmpty ? [] : [size]))
                XCTAssertTrue(app.staticTexts["Inbox"].firstMatch.waitForExistence(timeout: 60))
                shot("1-design-\(name)\(size)")
                app.terminate()
            }
        }
        for (name, look) in looks.prefix(2) {
            launch(["-widget-gallery", "-teps"] + look)
            XCTAssertTrue(app.staticTexts["7 TEPs open"].firstMatch.waitForExistence(timeout: 60), app.debugDescription)
            shot("1-design-\(name)-teps")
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
        XCTAssertTrue(text("Overdue", in: springboard).waitForExistence(timeout: 90), springboard.debugDescription)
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

    private func openSettings() {
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        for step in ["Open app menu", "Settings"] {
            XCTAssertTrue(option(step).waitForExistence(timeout: 15), app.debugDescription)
            option(step).tap()
        }
        XCTAssertTrue(option("Dark").waitForExistence(timeout: 15), app.debugDescription)
    }

    /// For iOS, a button that opens a menu or can stay pressed is no "button", so look for the name alone.
    private func option(_ name: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    /// Appearance and Accent color reach the shell and the widget. System follows the device, in the widget even
    /// without opening the app. Leaves Dark and Blue behind for the messages in the later tests.
    func test31Look() {
        addTeardownBlock { self.setDevice(dark: false) }
        openSettings()
        setDevice(dark: true)
        appIs(Self.light, "Light on a dark device")
        shot("31-app-light-device-dark")
        widgetIs(Self.light, "widget, Light on a dark device")
        shot("31-widget-light-device-dark")

        app.activate()
        option("Dark").tap()
        appIs(Self.dark, "Dark")
        setDevice(dark: false)
        appIs(Self.dark, "Dark on a light device")
        shot("31-app-dark-device-light")
        widgetIs(Self.dark, "widget, Dark on a light device")
        shot("31-widget-dark-device-light")

        app.activate()
        option("Blue").tap()
        // The app icon follows the accent color, and iOS says so.
        XCTAssertTrue(confirmIcon(), "no message for the icon in Blue")
        option("System").tap()
        appIs(Self.light, "System on a light device")
        shot("31-app-system-light")
        widgetIs(Self.light, "widget, System on a light device")
        shot("31-widget-system-light")
        setDevice(dark: true)
        widgetIs(Self.dark, "widget, System after the device changed")
        shot("31-widget-system-dark")
        app.activate()
        appIs(Self.dark, "System after the device changed")
        shot("31-app-system-dark")

        option("Dark").tap()
        sleep(2)
    }

    /// The icon on the home screen changes and changes back; the Settings show what iOS says, even after a restart.
    func test32AppIcon() {
        for (icon, other) in [("T", "Lines"), ("Lines", "T")] {
            openSettings()
            XCTAssertTrue(isChosen(other), app.debugDescription)
            option(icon).tap()
            sleep(2)
            shot("32-after-tap-\(icon)")
            confirmIcon()
            // Asked one after the other: an expectation gives up in the middle of a slow answer, which fails the test.
            for _ in 1...15 where !isChosen(icon) { sleep(2) }
            XCTAssertTrue(isChosen(icon), app.debugDescription)
            shot("32-settings-\(icon)")
            openSettings()
            XCTAssertTrue(option(icon).waitForExistence(timeout: 15))
            XCTAssertTrue(isChosen(icon), app.debugDescription)
            showIcon()
            // Blue since test31. Nothing else on the home screen has this tone: the widget is dark.
            waitForColor(Self.blueLight, atLeast: 0.0001, "icon \(icon) in Blue")
            shot("32-home-\(icon)")
        }
    }

    /// Always dark also holds on a home screen with light icons, and Automatic brings the light icon back.
    func test33AlwaysDarkIcon() {
        openSettings()
        XCTAssertTrue(option("Automatic").waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertTrue(isChosen("Automatic"), app.debugDescription)
        for (appearance, isLight) in [("Always dark", false), ("Automatic", true)] {
            option(appearance).tap()
            sleep(2)
            confirmIcon()
            for _ in 1...15 where !isChosen(appearance) { sleep(2) }
            XCTAssertTrue(isChosen(appearance), app.debugDescription)
            XCTAssertTrue(isChosen("Lines"), app.debugDescription)
            shot("33-settings-\(appearance)")
            showIcon()
            // As in test32, only the light icon has this tone.
            for _ in 1...30 where (share(of: Self.blueLight) >= 0.0001) != isLight { sleep(1) }
            shot("33-home-\(appearance)")
            XCTAssertTrue(isOnScreen(springboard.icons["Taskroom"].firstMatch), springboard.debugDescription)
            XCTAssertEqual(share(of: Self.blueLight) >= 0.0001, isLight, appearance)
            app.activate()
        }
    }

    private func isChosen(_ name: String) -> Bool {
        let element = option(name)
        return element.exists && (element.isSelected || element.value as? String == "1")
    }

    /// The message iOS shows after a change.
    @discardableResult private func confirmIcon() -> Bool {
        for owner in [springboard, app] {
            let confirm = owner.alerts.buttons.firstMatch
            guard confirm.waitForExistence(timeout: 10) else { continue }
            shot("32-ios-message")
            confirm.tap()
            return true
        }
        return false
    }

    private func showIcon() {
        XCUIDevice.shared.press(.home)
        sleep(2)
        for _ in 1...3 where !isOnScreen(springboard.icons["Taskroom"].firstMatch) {
            springboard.swipeLeft()
            sleep(1)
        }
    }

    /// Edit Widget: switch from Today to Inbox and to one area and back. Blocked tasks must be missing in the Inbox.
    func test3EditWidget() {
        choose("Inbox", for: "Today", inWidgetShowing: "Overdue")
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

    /// Inbox + TEPs: the open one stands above the tasks, also on an existing widget. A tap leads to the view TEPs, from
    /// a closed app as well as from an open one, there without losing text that was started. Done, it leaves the widget.
    func test3TepsInWidget() {
        choose("Inbox + TEPs", for: "Inbox", inWidgetShowing: Self.firstInInbox)
        app.terminate()
        goToWidget(showing: Self.tep)
        let tep = text(Self.tep, in: springboard), task = text(Self.firstInInbox, in: springboard)
        XCTAssertTrue(tep.waitForExistence(timeout: 60), springboard.debugDescription)
        XCTAssertTrue(task.waitForExistence(timeout: 20), springboard.debugDescription)
        sleep(2)
        shot("3-widget-teps")
        XCTAssertLessThan(tep.frame.maxY, task.frame.midY, "TEP below a task")
        XCTAssertFalse(text(Self.pausedTep, in: springboard).exists, "paused TEP")

        tep.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        XCTAssertTrue(newTep.waitForExistence(timeout: 60), app.debugDescription)
        shot("3-teps-after-start")

        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        startCapture("Angefangen")
        goToWidget(showing: Self.tep)
        text(Self.tep, in: springboard).tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        sleep(5)
        shot("3-teps-text-kept")
        XCTAssertEqual(titleField.value as? String, "Angefangen")
        XCTAssertFalse(newTep.exists)
        app.webViews.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(newTep.waitForExistence(timeout: 30), app.debugDescription)

        // Its box carries the title alone; the button beside it adds the rhythm.
        option(Self.tep).tap()
        sleep(2)
        shot("3-tep-done")
        goToWidget(showing: Self.firstInInbox)
        waitUntilGone(text(Self.tep, in: springboard), 60)
        sleep(2)
        shot("3-widget-tep-done")

        choose("Inbox", for: "Inbox + TEPs", inWidgetShowing: Self.firstInInbox)
    }

    /// PROBE #145, never merge: how long does a closed app take to come to the front after a tap in the widget?
    func test3Probe() {
        continueAfterFailure = true
        choose("Inbox + TEPs", for: "Inbox", inWidgetShowing: Self.firstInInbox)
        for round in 1...16 {
            if round == 9 { ask("last-an") }
            app.terminate()
            goToWidget(showing: Self.tep)
            let start = Date()
            text(Self.tep, in: springboard).tap()
            let tapped = Date().timeIntervalSince(start)
            let came = app.wait(for: .runningForeground, timeout: 20)
            let waited = Date().timeIntervalSince(start)
            let state = app.state.rawValue
            let there = newTep.waitForExistence(timeout: 120)
            let ready = Date().timeIntervalSince(start)
            print(String(format: "PROBE %d load=%d tap=%.1f wait20=%d after=%.1f stateThen=%d view=%d after=%.1f", round, round > 8 ? 1 : 0, tapped, came ? 1 : 0, waited, state, there ? 1 : 0, ready))
        }
        ask("last-aus")
    }

    private var newTep: XCUIElement { app.webViews.buttons["New TEP"].firstMatch }

    /// The sample TEP that is due every day, and the one that is paused (server/sample.go).
    private static let tep = "10 Minuten lesen", pausedTep = "Schreibtisch aufräumen"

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

    /// The connection is lost while the app is in the background: message, last state in the widget, and the way
    /// back without a tap and without losing text.
    func test5ConnectionLost() {
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        startCapture("Angefangen")
        XCUIDevice.shared.press(.home)
        ask("server-aus")
        app.activate()
        XCTAssertTrue(unreachable.waitForExistence(timeout: 60), app.debugDescription)
        XCTAssertTrue(app.buttons["Try again"].exists)
        shot("5-unreachable")

        // No Tailscale here, so the next link takes over. The button must lead somewhere in any case.
        app.buttons["Open Tailscale"].tap()
        let left = expectation(for: NSPredicate { [app] _, _ in app.state != .runningForeground }, evaluatedWith: nil)
        wait(for: [left], timeout: 60)
        sleep(3)
        shot("5-after-open-tailscale")

        goToWidget(showing: Self.firstInInbox)
        XCTAssertTrue(text("as of", in: springboard).waitForExistence(timeout: 60), springboard.debugDescription)
        XCTAssertTrue(text(Self.firstInInbox, in: springboard).exists, springboard.debugDescription)
        shot("5-widget-last-state")

        ask("server-an")
        app.activate()
        waitUntilGone(unreachable, 60)
        XCTAssertEqual(titleField.value as? String, "Angefangen")
        shot("5-back")
    }

    /// Opened without a connection.
    func test6StartWithoutConnection() {
        app.terminate()
        ask("server-aus")
        launch()
        XCTAssertTrue(unreachable.waitForExistence(timeout: 60))
        XCTAssertTrue(app.buttons["Open Tailscale"].exists)
        // The look chosen in test31, although nothing of Taskroom has loaded yet.
        appIs(Self.dark, "message with the chosen look")
        waitForColor(Self.blueDark, atLeast: 0.01, "main button with the chosen look")
        shot("6-start-without-connection")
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
    func test7SessionEnded() {
        launch()
        XCTAssertTrue(list.waitForExistence(timeout: 60))
        goToWidget(showing: Self.firstInInbox)
        app.activate()
        ask("abmelden")
        goToWidget(showing: "Open Taskroom to sign in")
        XCTAssertTrue(text("Open Taskroom to sign in", in: springboard).waitForExistence(timeout: 90), springboard.debugDescription)
        shot("7-widget-signed-out")
        XCTAssertFalse(text(Self.firstInInbox, in: springboard).exists)
        app.activate()
        XCTAssertTrue(app.webViews.buttons["Sign in"].firstMatch.waitForExistence(timeout: 30), app.debugDescription)
        shot("7-app-signed-out")
    }

    /// With dark icons on the home screen, iOS shows the dark version. Comes last, because the widget changes with it.
    func test8DarkIcon() {
        showIcon()
        XCTAssertEqual(share(of: Self.blueDark), 0, accuracy: 0.0001, "light icon")
        XCTAssertTrue(editHomeScreen("Customize"), springboard.debugDescription)
        let dark = springboard.buttons["Dark"].firstMatch
        let isThere = dark.waitForExistence(timeout: 15)
        shot("8-customize")
        XCTAssertTrue(isThere, springboard.debugDescription)
        dark.tap()
        sleep(2)
        XCUIDevice.shared.press(.home)
        showIcon()
        sleep(3)
        shot("8-home-dark")
        // Blue since test31. Nothing else has this tone: the widget has been without tasks since test7.
        waitForColor(Self.blueDark, atLeast: 0.0001, "dark icon")
    }

    /// The home button may lead to another page of the home screen than the one with the widget. iOS also takes its
    /// time to draw a widget anew, so look at every page more than once and never stay on the last one.
    private func goToWidget(showing part: String) {
        for _ in 1...4 {
            // From any other page, the home button leads to the first one.
            XCUIDevice.shared.press(.home)
            for _ in 1...3 {
                let widget = text(part, in: springboard)
                if widget.waitForExistence(timeout: 8), isOnScreen(widget) { return }
                springboard.swipeLeft()
                sleep(1)
            }
        }
        XCUIDevice.shared.press(.home)
        sleep(1)
    }

    /// Instead of `isHittable`, which fails the test while iOS is drawing a widget anew.
    private func isOnScreen(_ element: XCUIElement) -> Bool {
        guard element.exists else { return false }
        let frame = element.frame
        return !frame.isEmpty && springboard.frame.contains(frame)
    }

    /// Chooses an entry of the menu "Edit" on the home screen.
    private func editHomeScreen(_ entry: String) -> Bool {
        // Press an empty spot until the home screen can be edited.
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 2.5)
        let edit = springboard.buttons["Edit"]
        guard edit.waitForExistence(timeout: 5) else { return false }
        edit.tap()
        let button = springboard.buttons[entry]
        guard button.waitForExistence(timeout: 5) else { return false }
        button.tap()
        return true
    }

    private func addWidget() {
        XCUIDevice.shared.press(.home)
        sleep(2)
        _ = editHomeScreen("Add Widget")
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
