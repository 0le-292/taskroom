import Foundation

/// The one request of the widget. The server decides what belongs in the Inbox and in which order (ADR 0005).
enum TaskroomAPI {
    static let baseURL: URL = {
        let text = Bundle.main.object(forInfoDictionaryKey: "TaskroomURL") as? String ?? ""
        return URL(string: text)!
    }()

    enum Failure: Error { case signedOut, http(Int) }

    private struct Answer: Decodable { let inbox: [WidgetTask] }

    private static let urlSession: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 6
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }()

    static func inbox(_ session: Session) async throws -> [WidgetTask] {
        var request = URLRequest(url: baseURL.appendingPathComponent("api/taskroom/widget"))
        request.setValue(session.token, forHTTPHeaderField: "Authorization")
        let (data, response) = try await urlSession.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw Failure.signedOut }
        guard status == 200 else { throw Failure.http(status) }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(Answer.self, from: data).inbox
    }
}
