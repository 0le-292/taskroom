import Foundation

/// Links from the widget into the app.
enum DeepLink: Equatable {
    case home
    case task(String)
    case teps

    var url: URL {
        switch self {
        case .home: return URL(string: "taskroom://home")!
        case .teps: return URL(string: "taskroom://teps")!
        case .task(let id): return URL(string: "taskroom://task/\(id)")!
        }
    }

    init?(_ url: URL) {
        guard url.scheme == "taskroom" else { return nil }
        switch url.host() {
        case "home": self = .home
        case "teps": self = .teps
        case "task":
            // Record ids are plain letters and digits; anything else never reaches the address.
            let id = url.lastPathComponent
            guard !id.isEmpty, id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) else { return nil }
            self = .task(id)
        default: return nil
        }
    }
}
