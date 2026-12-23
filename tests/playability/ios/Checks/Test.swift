import XCTest

@MainActor
final class Climb: XCTestCase {
    func record(_ name: String) {
        let image = XCUIScreen.main.screenshot()
        let a = XCTAttachment(screenshot: image)
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    func testClimb() throws {
        continueAfterFailure = false
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        let url = try XCTUnwrap(URL(string: try XCTUnwrap(ProcessInfo.processInfo.environment["MOUNTAIN_URL"])))
        XCUIDevice.shared.system.open(url)
        sleep(2)
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }

        let web = safari.webViews.firstMatch
        let button: (String) -> XCUIElement = { name in
            web.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", name)).firstMatch
        }
        let begin = button("Begin")
        guard begin.waitForExistence(timeout: 35) else {
            record("problem")
            print("The game did not expose its Begin button")
            XCTFail("Did not enter the title screen")
            return
        }

        // On a new simulator Safari can show its own first-use tip over
        // the bottom right of the page, covering the rider selector.
        let tip = safari.staticTexts["View Bookmarks, Share Menu and Open Tabs"]
        if tip.exists {
            let dismiss = safari.buttons["xmark.circle.fill"].firstMatch
            if dismiss.exists { dismiss.tap() }
            // Rotation can leave Safari's accessibility hit point stale.
            // Only retry while the tip itself is still covering the rider.
            if !tip.waitForNonExistence(timeout: 2) {
                let close = safari.windows.firstMatch.coordinate(
                    withNormalizedOffset: CGVector(dx: 0.886, dy: 0.497))
                close.tap()
                XCTAssertTrue(tip.waitForNonExistence(timeout: 3), "Safari first-use tip")
            }
        }

        sleep(1)
        record("menu")
        for item in [
            "Begin", "Practice", "Presentation Day", "Time Trial",
            "How to Play", "Settings", "Credits", "Change rider"
        ] {
            XCTAssertTrue(button(item).exists, item)
        }

        if url.path == "/benchmark" && url.host == "127.0.0.1" {
            let present = button("Presentation Day")
            let target = safari.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))
            target.withOffset(CGVector(dx: present.frame.midX, dy: present.frame.midY)).tap()
            XCTAssertTrue(button("Pause").waitForExistence(timeout: 5))
            sleep(28)
            record("ascent")
            sleep(41)
            record("summit")
            XCTAssertTrue(button("Run again").waitForExistence(timeout: 7))

            func choose(_ name: String) {
                let item = button(name)
                XCTAssertTrue(item.waitForExistence(timeout: 4), name)
                target.withOffset(CGVector(dx: item.frame.midX, dy: item.frame.midY)).tap()
            }

            choose("Tairn & Andarna")
            XCTAssertTrue(button("Full view").waitForExistence(timeout: 3))
            record("tairn")
            choose("Andarna")
            XCTAssertTrue(button("Tairn").waitForExistence(timeout: 3))
            record("andarna")
            choose("Full view")
            XCTAssertTrue(button("Close-up").waitForExistence(timeout: 3))
            sleep(1)
            record("field")
            choose("Replay arrival")
            XCTAssertTrue(button("Skip").waitForExistence(timeout: 4))
            sleep(3)
            record("flight")
            choose("Skip")
            XCTAssertTrue(button("Tairn & Andarna").waitForExistence(timeout: 3))
            return
        }

        let area = safari.windows.firstMatch
        let origin = area.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))

        // WebKit exposes buttons with aria-pressed as switches.
        func control(_ name: String) -> XCUIElement {
            let toggle = web.switches[name]
            return toggle.exists ? toggle : button(name)
        }

        func tapButton(_ name: String, timeout: Double = 7) {
            let item = control(name)
            XCTAssertTrue(item.waitForExistence(timeout: timeout), name)
            origin.withOffset(CGVector(dx: item.frame.midX, dy: item.frame.midY)).tap()
        }

        tapButton("Change rider")
        XCTAssertTrue(web.switches.firstMatch.waitForExistence(timeout: 7) || button("Liam Mairi").exists)
        for name in [
            "Violet Sorrengail", "Rhiannon Matthias", "Ridoc Gamlyn", "Sawyer Henrick",
            "Jack Barlowe", "Dain Aetos", "Imogen Cardulo", "Bodhi Durran",
            "Xaden Riorson", "Garrick Tavis", "Liam Mairi"
        ] {
            XCTAssertTrue(control(name).waitForExistence(timeout: 6), name)
        }
        sleep(1)
        record("riders")

        tapButton("Liam Mairi")
        sleep(1)
        record("honor")
        XCTAssertFalse(button("Select rider").exists)
        XCTAssertTrue(web.staticTexts.allElementsBoundByIndex.contains { $0.label.contains("been my honor") })

        tapButton("Xaden Riorson")
        XCTAssertTrue(button("Select rider").waitForExistence(timeout: 25))
        sleep(1)
        record("xaden-portrait")
        tapButton("View in 3D")
        XCTAssertTrue(button("View portrait").waitForExistence(timeout: 6))
        sleep(2)
        record("xaden")
        let preview = web.coordinate(withNormalizedOffset: CGVector(dx: 0.76, dy: 0.44))
        for framing in ["close", "full", "return"] {
            preview.tap()
            sleep(1)
            record("xaden-\(framing)")
            XCTAssertTrue(button("View portrait").exists)
        }
        tapButton("View portrait")
        XCTAssertTrue(button("View in 3D").waitForExistence(timeout: 6))

        tapButton("Imogen Cardulo")
        XCTAssertTrue(button("Select rider").waitForExistence(timeout: 25))
        sleep(1)
        record("portrait")
        tapButton("View in 3D")
        XCTAssertTrue(button("View portrait").waitForExistence(timeout: 6))
        sleep(1)
        record("model")
        let head = web.coordinate(withNormalizedOffset: CGVector(dx: 0.76, dy: 0.44))
        head.tap()
        sleep(1)
        record("close")
        head.press(
            forDuration: 0.10, thenDragTo: head.withOffset(CGVector(dx: -88, dy: 0)),
            withVelocity: .slow, thenHoldForDuration: 0.1)
        sleep(1)
        record("turned")
        XCTAssertTrue(button("View portrait").exists)
        tapButton("Select rider")
        XCTAssertTrue(button("Change rider").waitForExistence(timeout: 6))
        XCTAssertTrue(button("Imogen Cardulo").exists)
        sleep(1)
        record("imogen")
        print("PASS mobile Safari, eleven portraits, locked tribute, 3D preview and selection")

        let practice = button("Practice").frame
        // In landscape, Safari includes offscreen decoration in the first
        // button's accessibility frame. The next row has the correct height.
        origin.withOffset(CGVector(dx: 129, dy: practice.midY - practice.height)).tap()
        let sprint = button("Sprint")
        XCTAssertTrue(sprint.waitForExistence(timeout: 6))
        sleep(1)
        record("course")
        origin.withOffset(CGVector(dx: sprint.frame.midX, dy: sprint.frame.midY)).tap()
        let grid = web.coordinate(withNormalizedOffset: CGVector(dx: 0.216, dy: 0.75))
        grid.press(
            forDuration: 0.10, thenDragTo: grid.withOffset(CGVector(dx: 0, dy: -72)),
            withVelocity: .fast, thenHoldForDuration: 1.5)
        record("moved")

        let pause = button("Pause")
        XCTAssertTrue(pause.exists)
        origin.withOffset(CGVector(dx: pause.frame.midX, dy: pause.frame.midY)).tap()
        XCTAssertTrue(button("Resume").waitForExistence(timeout: 5))
        record("pause")
        XCTAssertTrue(web.staticTexts.allElementsBoundByIndex.contains { $0.label.contains("Granite Pillars") })

        let settings = button("Settings")
        origin.withOffset(CGVector(dx: settings.frame.midX, dy: settings.frame.midY)).tap()
        let back = button("Back")
        XCTAssertTrue(back.waitForExistence(timeout: 6))
        record("settings")
        origin.withOffset(CGVector(dx: back.frame.midX, dy: back.frame.midY)).tap()

        let retry = button("Retry checkpoint")
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        origin.withOffset(CGVector(dx: retry.frame.midX, dy: retry.frame.midY)).tap()

        let jump = button("Jump or release")
        XCTAssertTrue(jump.waitForExistence(timeout: 6))
        origin.withOffset(CGVector(dx: jump.frame.midX, dy: jump.frame.midY)).tap()
        record("leap")
        print(
            "PASS mobile Safari, rotation, practice, sprint, joystick, granite checkpoint, pause, settings, retry and jump"
        )
    }
}
