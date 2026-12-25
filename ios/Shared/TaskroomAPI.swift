import Foundation

/// PROTOTYPE M7.1. Puts the Inbox together from three ordinary list requests.
///
/// It repeats what "Blocked" means, which the finished app must not do: there, a read-only endpoint on the
/// server delivers finished lists (spec M7). Then `inbox` becomes a single request.
enum TaskroomAPI {
    static let baseURL: URL = {
        let text = Bundle.main.object(forInfoDictionaryKey: "TaskroomURL") as? String ?? ""
        return URL(string: text)!
    }()

    enum Failure: Error { case signedOut, http(Int) }

    private struct Page<Item: Decodable>: Decodable { let items: [Item] }
    private struct TaskRecord: Decodable { let id, title, area, due_date, today_mark: String }
    private struct BlockerRecord: Decodable { let task: String }
    private struct ChecklistRecord: Decodable { let task: String; let done: Bool }

    private static let urlSession: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 6
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }()

    static func inbox(_ session: Session) async throws -> [WidgetTask] {
        guard session.isValid, let user = session.userID else { throw Failure.signedOut }
        // First alone: only this one has to wake the VPN.
        let tasks = try await list(
            "tasks", session, filter: #"status = "open" && availability = "available" && deleted_at = """#,
            sort: "-inbox_at,-id", fields: "id,title,area,due_date,today_mark", of: TaskRecord.self)
        if tasks.isEmpty {
            // PocketBase answers a rejected session with an empty list instead of an error. The own
            // user record is only visible with a valid session, so it tells both cases apart.
            struct User: Decodable { let id: String }
            do {
                _ = try await get("api/collections/users/records/\(user)", session, [], as: User.self)
            } catch Failure.http(404) {
                throw Failure.signedOut
            }
            return []
        }
        async let blockers = list(
            "blockers", session,
            filter: #"task.status = "open" && blocker.status = "open" && blocker.deleted_at = """#,
            sort: "id", fields: "task", of: BlockerRecord.self)
        async let checklists = list(
            "checklist_items", session, filter: #"task.status = "open" && task.deleted_at = """#,
            sort: "id", fields: "task,done", of: ChecklistRecord.self)
        let blocked = Set(try await blockers.map(\.task))
        let items = Dictionary(grouping: try await checklists, by: \.task)
        return tasks.filter { !blocked.contains($0.id) }.map { task in
            WidgetTask(
                id: task.id, title: task.title, area: task.area, dueDate: task.due_date, todayMark: task.today_mark,
                checklistDone: items[task.id]?.filter(\.done).count ?? 0, checklistTotal: items[task.id]?.count ?? 0)
        }
    }

    private static func list<Item: Decodable>(
        _ collection: String, _ session: Session, filter: String, sort: String, fields: String, of type: Item.Type
    ) async throws -> [Item] {
        try await get("api/collections/\(collection)/records", session, [
            URLQueryItem(name: "filter", value: filter),
            URLQueryItem(name: "sort", value: sort),
            URLQueryItem(name: "perPage", value: "1000"),
            URLQueryItem(name: "skipTotal", value: "true"),
            URLQueryItem(name: "fields", value: fields),
        ], as: Page<Item>.self).items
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
