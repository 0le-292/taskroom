import Foundation
// Writes a profile next to the program, like an installer does, and asks for the group the way the app does.
let list = try! PropertyListSerialization.data(fromPropertyList: ["ExpirationDate": Date(), "Entitlements": ["com.apple.security.application-groups": Array(CommandLine.arguments.dropFirst())]] as [String: Any], format: .xml, options: 0)
try! (Data([0x30, 0x82, 0xFF]) + list + Data([0xA0, 0x00])).write(to: Bundle.main.bundleURL.appendingPathComponent("embedded.mobileprovision"))
print(SigningProfile.groupID ?? "NONE")
