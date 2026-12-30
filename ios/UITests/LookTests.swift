import XCTest

/// What app and widget make of the values the page reports. The Settings in the browser are the only place that
/// writes them, but an older page or a newer one may report something else.
final class LookTests: XCTestCase {
    func testTakesWhatTheSettingsStore() {
        XCTAssertEqual(
            Look(reported: #"{"appearance":"system","accentColor":"blue"}"#),
            Look(appearance: "system", accentColor: "blue"))
        let look = Look(reported: #"{"appearance":"dark","accentColor":null}"#)
        XCTAssertEqual(look.appearance, .dark)
        XCTAssertEqual(look.accentColor, .rust)
    }

    func testMissingOrUnknownMeansTheDefault() {
        for text in ["", "null", "{}", #"{"appearance":null,"accentColor":null}"#, #"{"appearance":"graphite"}"#] {
            let look = Look(reported: text)
            XCTAssertEqual(look.appearance, .light, text)
            XCTAssertEqual(look.accentColor, .rust, text)
        }
    }

    func testSurvivesTheSharedStorage() throws {
        let look = Look(appearance: "dark", accentColor: "blue")
        XCTAssertEqual(try JSONDecoder().decode(Look.self, from: JSONEncoder().encode(look)), look)
    }
}
