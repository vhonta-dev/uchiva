import Foundation

struct APIError: LocalizedError {
    let status: Int
    let code: String?
    let message: String

    var errorDescription: String? { message }
    var requiresSignIn: Bool {
        status == 401 || (300..<400).contains(status) || code == "ACCOUNT_DELETION_PENDING"
    }
}

final class APIClient {
    let origin: URL
    private let session: URLSession

    init(origin: URL, transport: URLSession? = nil) {
        self.origin = origin
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        session = transport ?? URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }

    static func https(_ url: URL) -> Bool {
        url.scheme == "https" && url.host != nil && url.user == nil && url.password == nil && url.fragment == nil
    }

    func url(_ path: String, query: [URLQueryItem] = []) throws -> URL {
        guard path.hasPrefix("/"), var parts = URLComponents(url: origin, resolvingAgainstBaseURL: false) else {
            throw URLError(.badURL)
        }
        parts.path = path
        parts.queryItems = query.isEmpty ? nil : query
        guard let url = parts.url, Self.https(url) else { throw URLError(.badURL) }
        return url
    }

    func get<Value: Decodable>(
        _ path: String, token: String? = nil, query: [URLQueryItem] = []
    ) async throws -> Value {
        try await decode(url(path, query: query), token: token)
    }

    func post<Value: Decodable>(
        _ path: String, body: some Encodable, token: String? = nil
    ) async throws -> Value {
        try await decode(url(path), token: token, body: JSONEncoder().encode(body))
    }

    func decode<Value: Decodable>(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json"
    ) async throws -> Value {
        let response = try await data(url, token: token, body: body, contentType: contentType)
        return try JSONDecoder().decode(Value.self, from: response)
    }

    func data(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        accept: String = "application/json"
    ) async throws -> Data {
        guard Self.https(url) else { throw URLError(.badURL) }
        var request = URLRequest(url: url)
        request.setValue(accept, forHTTPHeaderField: "Accept")
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.httpMethod = "POST"
            request.httpBody = body
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard (200..<300).contains(http.statusCode) else {
            struct Problem: Decodable { let code: String?; let message: String? }
            let problem = try? JSONDecoder().decode(Problem.self, from: data)
            throw APIError(
                status: http.statusCode,
                code: problem?.code,
                message: problem?.message ?? "The server could not complete the request. Try again."
            )
        }
        return data
    }

    @MainActor
    func events(_ path: String, token: String, onHint: (Int?) async -> Void) async throws {
        var request = URLRequest(url: try url(path), timeoutInterval: 45)
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard http.statusCode == 200, http.mimeType == "text/event-stream" else {
            throw APIError(status: http.statusCode, code: nil, message: "Live updates are unavailable.")
        }
        var event = ""
        struct Revision: Decodable { let revision: Int }
        for try await line in bytes.lines {
            try Task.checkCancellation()
            if line.hasPrefix("event:") {
                event = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
            } else if line.hasPrefix("data:") {
                switch event {
                case "ready":
                    await onHint(nil)
                case "competition-changed":
                    if let hint = try? JSONDecoder().decode(Revision.self, from: Data(line.dropFirst(5).utf8)),
                       hint.revision >= 0 {
                        await onHint(hint.revision)
                    }
                default: break
                }
                event = ""
            }
        }
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
