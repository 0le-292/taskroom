import Foundation

/// PROTOTYPE M7.1. Reads a few open tasks with the ordinary list request.
///
/// Known gap: tasks that are Blocked are not left out. The real widget gets finished lists from its own
/// read-only endpoint on the server (spec M7), so no rules are repeated here.
enum TaskroomAPI {
    static let baseURL: URL = {
        let text = Bundle.main.object(forInfoDictionaryKey: "TaskroomURL") as? String ?? ""
        return URL(string: text)!
    }()

    enum Failure: Error { case signedOut, http(Int) }

    private struct Page: Decodable { let items: [WidgetTask] }

    private static let urlSession: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 6
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }()

    static func openTasks(_ session: Session) async throws -> [WidgetTask] {
        guard session.isValid, let user = session.userID else { throw Failure.signedOut }
        let tasks = try await get("api/collections/tasks/records", session, [
            URLQueryItem(name: "filter", value: #"status = "open" && availability = "available" && deleted_at = """#),
            URLQueryItem(name: "sort", value: "-inbox_at,-id"),
            URLQueryItem(name: "perPage", value: "4"),
            URLQueryItem(name: "fields", value: "id,title"),
        ], as: Page.self).items
        if tasks.isEmpty {
            // PocketBase answers a rejected session with an empty list instead of an error. The own
            // user record is only visible with a valid session, so it tells both cases apart.
            struct User: Decodable { let id: String }
            do {
                _ = try await get("api/collections/users/records/\(user)", session, [], as: User.self)
            } catch Failure.http(404) {
                throw Failure.signedOut
            }
        }
        return tasks
    }

    private static func get<T: Decodable>(
        _ path: String, _ session: Session, _ query: [URLQueryItem], as type: T.Type
    ) async throws -> T {
        var components = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { components.queryItems = query }
        var request = URLRequest(url: components.url!)
        request.setValue(session.token, forHTTPHeaderField: "Authorization")
        let (data, response) = try await urlSession.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw Failure.signedOut }
        guard status == 200 else { throw Failure.http(status) }
        return try JSONDecoder().decode(type, from: data)
    }
}
