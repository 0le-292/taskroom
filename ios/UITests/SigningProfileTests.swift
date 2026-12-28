import XCTest

/// Under which name app and widget find their shared storage. The simulator has no profile, so these are the only
/// checks of what the installers make of it on a real iPhone.
final class SigningProfileTests: XCTestCase {
    /// Like the real file: a readable property list inside a signed container.
    private func sharedGroup(_ groups: [String]) throws -> String? {
        let list = try PropertyListSerialization.data(
            fromPropertyList: [
                "ExpirationDate": Date(), "Entitlements": ["com.apple.security.application-groups": groups],
            ], format: .xml, options: 0)
        let file = Data([0x30, 0x82, 0xFF]) + list + Data([0xA0, 0x00])
        return try XCTUnwrap(SigningProfile.parse(file)).sharedGroup
    }

    func testSideStoreAppendsTheTeam() throws {
        XCTAssertEqual(try sharedGroup(["group.taskroom.shared.TEAM123456"]), "group.taskroom.shared.TEAM123456")
    }

    /// The widget said "Open Taskroom to sign in" for ever (28.12.2026).
    func testILoaderUsesItsOwnName() throws {
        XCTAssertEqual(try sharedGroup(["group.de.taskroom.app.TEAM123456"]), "group.de.taskroom.app.TEAM123456")
    }

    func testAppAndWidgetChooseTheSameGroupInAnyOrder() throws {
        let groups = ["group.de.taskroom.app.TEAM123456", "group.taskroom.shared.TEAM123456"]
        XCTAssertEqual(try sharedGroup(groups), "group.taskroom.shared.TEAM123456")
        XCTAssertEqual(try sharedGroup(groups.reversed()), "group.taskroom.shared.TEAM123456")
        XCTAssertEqual(try sharedGroup(["group.b", "group.a"]), "group.a")
    }

    func testWithoutAGroupThereIsNoStorage() throws {
        XCTAssertNil(try sharedGroup([]))
    }
}
