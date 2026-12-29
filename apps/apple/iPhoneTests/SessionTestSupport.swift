import Foundation
@testable import Uchiva

@MainActor
func makeSession(_ credentials: MemoryCredentials, firebase: (any FirebaseProofProvider)? = nil) -> SessionStore {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [Stub.self]
    let origin = URL(string: "https://uchiva.example.invalid")!
    return SessionStore(
        api: APIClient(origin: origin, transport: URLSession(configuration: configuration)),
        credentials: credentials, firebase: firebase ?? DisabledFirebase()
    )
}

@MainActor
private struct DisabledFirebase: FirebaseProofProvider {
    func proof(for provider: SocialProvider) async throws -> String? { nil }
    func clear() { }
}

final class MemoryCredentials: CredentialStore {
    var value: StoredSession?
    init(_ value: StoredSession?) { self.value = value }
    func load() throws -> StoredSession? { value }
    func save(_ credential: StoredSession) throws { value = credential }
    func clear() throws { value = nil }
}

final class Exercise: @unchecked Sendable {
    struct Step {
        let path: String
        let query: String?
        let token: String
        let reply: String?
        let status: Int
        let photo: Data?

        init(path: String, query: String? = nil, token: String, reply: String?, status: Int = 200, photo: Data? = nil) {
            self.path = path
            self.query = query
            self.token = token
            self.reply = reply
            self.status = status
            self.photo = photo
        }
    }

    static let active = NSLock()
    static var current: Exercise?
    private let lock = NSLock()
    private let ordered: Bool
    private var steps: [Step]
    private var bodies: [Data] = []

    init(_ steps: [Step], ordered: Bool = true) {
        self.steps = steps
        self.ordered = ordered
    }

    @MainActor
    static func run(_ steps: [Step], ordered: Bool = true, during: () async -> Void) async -> [Data]? {
        let exercise = Exercise(steps, ordered: ordered)
        active.withLock { current = exercise }
        defer { active.withLock { current = nil } }
        await during()
        return exercise.lock.withLock { exercise.steps.isEmpty ? exercise.bodies : nil }
    }

    func next(_ request: URLRequest) -> Step? {
        lock.withLock {
            let matches: (Step) -> Bool = { step in
                request.url?.path == step.path
                    && (step.query == nil || request.url?.query == step.query)
                    && request.value(forHTTPHeaderField: "Authorization") == "Bearer \(step.token)"
                    && (step.photo == nil || (
                        request.cachePolicy == .reloadIgnoringLocalCacheData
                        && request.value(forHTTPHeaderField: "Cache-Control") == "no-store"
                    ))
            }
            let step: Step
            if ordered {
                guard let first = steps.first, matches(first) else { return nil }
                step = steps.removeFirst()
            } else {
                guard let index = steps.firstIndex(where: matches) else { return nil }
                step = steps.remove(at: index)
            }
            if let body = request.httpBody {
                bodies.append(body)
            } else if let stream = request.httpBodyStream {
                stream.open()
                defer { stream.close() }
                var body = Data()
                var buffer = [UInt8](repeating: 0, count: 1024)
                var count = stream.read(&buffer, maxLength: buffer.count)
                while count > 0 {
                    body.append(contentsOf: buffer.prefix(count))
                    count = stream.read(&buffer, maxLength: buffer.count)
                }
                bodies.append(body)
            }
            return step
        }
    }
}

private final class Stub: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { request.url?.host == "uchiva.example.invalid" }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() { }
    override func startLoading() {
        let exercise = Exercise.active.withLock { Exercise.current }
        guard let step = exercise?.next(request), let data = step.photo ?? step.reply.map({ Data($0.utf8) }), let url = request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.timedOut))
            return
        }
        guard let response = HTTPURLResponse(url: url, statusCode: step.status, httpVersion: nil, headerFields: nil) else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data)
        client?.urlProtocolDidFinishLoading(self)
    }
}
