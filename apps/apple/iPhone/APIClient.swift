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

enum CompetitionEvent: Sendable, Equatable {
    case ready(Int?)
    case heartbeat
    case changed(Int)
}

final class APIClient: Sendable {
    let origin: URL
    private let session: URLSession

    init(origin: URL, transport: URLSession? = nil) {
        self.origin = origin
        let config = URLSessionConfiguration.default
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.httpCookieStorage = nil
        _ = Self.evictLegacyAvatarCache
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        session = transport ?? URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }

    private static let evictLegacyAvatarCache: Void = {
        let directory = URL.cachesDirectory.appendingPathComponent("uchiva-http-cache", isDirectory: true)
        try? FileManager.default.removeItem(at: directory)
    }()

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
        _ path: String, body: some Encodable, token: String? = nil, query: [URLQueryItem] = []
    ) async throws -> Value {
        try await decode(url(path, query: query), token: token, body: JSONEncoder().encode(body))
    }

    func delete<Value: Decodable>(
        _ path: String, token: String? = nil, query: [URLQueryItem] = []
    ) async throws -> Value {
        try await decode(url(path, query: query), token: token, method: "DELETE")
    }

    func decode<Value: Decodable>(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        method: String? = nil
    ) async throws -> Value {
        let response = try await data(url, token: token, body: body, contentType: contentType, method: method)
        return try JSONDecoder().decode(Value.self, from: response)
    }

    func data(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        accept: String = "application/json", method: String? = nil
    ) async throws -> Data {
        guard Self.https(url) else { throw URLError(.badURL) }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue(accept, forHTTPHeaderField: "Accept")
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let method {
            request.httpMethod = method
        }
        if let body {
            if method == nil { request.httpMethod = "POST" }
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

    func events(
        _ path: String, token: String, onEvent: @escaping @Sendable (CompetitionEvent) async -> Void
    ) async throws {
        var request = URLRequest(url: try url(path), timeoutInterval: 45)
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard http.statusCode == 200, http.mimeType == "text/event-stream" else {
            throw APIError(status: http.statusCode, code: nil, message: "Live updates are unavailable.")
        }
        var event = ""
        struct RevisionPayload: Decodable { let revision: Int? }
        let decoder = JSONDecoder()
        for try await line in bytes.lines {
            try Task.checkCancellation()
            if line.hasPrefix("event:") {
                event = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
            } else if line.hasPrefix("data:") {
                let payload = Data(line.dropFirst(5).utf8)
                switch event {
                case "ready":
                    let parsed = try? decoder.decode(RevisionPayload.self, from: payload)
                    let revision = parsed?.revision.flatMap { $0 >= 0 ? $0 : nil }
                    await onEvent(.ready(revision))
                case "heartbeat":
                    await onEvent(.heartbeat)
                case "competition-changed":
                    if let parsed = try? decoder.decode(RevisionPayload.self, from: payload),
                       let revision = parsed.revision, revision >= 0 {
                        await onEvent(.changed(revision))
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
