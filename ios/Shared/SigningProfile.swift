import Foundation

/// Reads the provisioning profile the installer put into the bundle.
///
/// The installer decides on the name of the app group, so the real one is only known at runtime: SideStore appends the
/// team identifier to the declared name, iLoader ignores it and uses `group.<bundle>.<team>`. The simulator has no
/// profile; there the declared name is valid as it is.
struct SigningProfile {
    static let declaredGroup = "group.taskroom.shared"

    let groups: [String]
    let expires: Date?

    static let current: SigningProfile? = load()

    static var groupID: String? {
        guard let profile = current else { return declaredGroup }
        return profile.sharedGroup
    }

    /// App and widget each choose for themselves, so the choice must not depend on the order in the profile.
    var sharedGroup: String? {
        groups.filter { $0.hasPrefix(Self.declaredGroup) }.min() ?? groups.min()
    }

    private static func load() -> SigningProfile? {
        var bundles = [Bundle.main.bundleURL]
        if Bundle.main.bundleURL.pathExtension == "appex" {
            bundles.append(Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent())
        }
        for bundle in bundles {
            let url = bundle.appendingPathComponent("embedded.mobileprovision")
            if let data = try? Data(contentsOf: url), let profile = parse(data) { return profile }
        }
        return nil
    }

    /// The profile is a signed container with a readable property list inside.
    static func parse(_ data: Data) -> SigningProfile? {
        guard let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(
                  from: data.subdata(in: start.lowerBound..<end.upperBound), format: nil) as? [String: Any]
        else { return nil }
        let entitlements = plist["Entitlements"] as? [String: Any]
        return SigningProfile(
            groups: entitlements?["com.apple.security.application-groups"] as? [String] ?? [],
            expires: plist["ExpirationDate"] as? Date
        )
    }
}
