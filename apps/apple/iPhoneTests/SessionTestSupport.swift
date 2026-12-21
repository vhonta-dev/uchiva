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
        let token: String
        let reply: String?
    }

    static let active = NSLock()
    static var current: Exercise?
    private let lock = NSLock()
    private var steps: [Step]
    private var bodies: [Data] = []

    init(_ steps: [Step]) { self.steps = steps }

    @MainActor
    static func run(_ steps: [Step], during: () async -> Void) async -> [Data]? {
        let exercise = Exercise(steps)
        active.withLock { current = exercise }
        defer { active.withLock { current = nil } }
        await during()
        return exercise.lock.withLock { exercise.steps.isEmpty ? exercise.bodies : nil }
    }

    func next(_ request: URLRequest) -> Step? {
        lock.withLock {
            guard let step = steps.first,
                  request.url?.path == step.path,
                  request.value(forHTTPHeaderField: "Authorization") == "Bearer \(step.token)"
            else { return nil }
            steps.removeFirst()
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
        guard let step = exercise?.next(request), let reply = step.reply, let url = request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.timedOut))
            return
        }
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil) else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(reply.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}
