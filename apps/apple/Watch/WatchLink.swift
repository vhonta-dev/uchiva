import Foundation
import UchivaCore
import WatchConnectivity

@MainActor
final class WatchLink: NSObject, WCSessionDelegate {
    enum LinkError: Error { case incompatible }

    private static let sendTimeoutSeconds: TimeInterval = 8
    private let session = WCSession.default
    var onHint: ((WatchHint) -> Void)?
    var onReachability: (() -> Void)?

    var ready: Bool {
        session.activationState == .activated && session.isReachable
    }

    var hasCompanion: Bool {
        session.activationState == .activated && session.isCompanionAppInstalled
    }

    func activate() {
        guard WCSession.isSupported() else { return }
        session.delegate = self
        session.activate()
    }

    func request(_ request: WatchRequest) async throws -> WatchReply {
        guard ready else { throw URLError(.notConnectedToInternet) }
        let payload = try JSONEncoder().encode(request)
        let data = try await sendWithTimeout(payload, seconds: Self.sendTimeoutSeconds)
        let response = try JSONDecoder().decode(WatchReply.self, from: data)
        guard response.version == WatchRequest.currentVersion else { throw LinkError.incompatible }
        return response
    }

    private func sendWithTimeout(_ payload: Data, seconds: TimeInterval) async throws -> Data {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Data, Error>) in
            let gate = OnceReply(continuation)
            DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + seconds) {
                gate.resume(throwing: URLError(.timedOut))
            }
            session.sendMessageData(payload) { data in
                gate.resume(returning: data)
            } errorHandler: { error in
                gate.resume(throwing: error)
            }
        }
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        Task { @MainActor in
            if session.activationState == .activated, session.isCompanionAppInstalled {
                try? session.updateApplicationContext([WatchRequest.readinessContextKey: Date().timeIntervalSince1970])
            }
            received(session.receivedApplicationContext[WatchHint.contextKey] as? Data)
            onReachability?()
        }
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        Task { @MainActor in onReachability?() }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        let data = context[WatchHint.contextKey] as? Data
        Task { @MainActor in received(data) }
    }

    nonisolated func session(_ session: WCSession, didReceiveMessageData messageData: Data) {
        Task { @MainActor in received(messageData) }
    }

    private func received(_ data: Data?) {
        guard let data, let hint = try? JSONDecoder().decode(WatchHint.self, from: data),
              hint.version == WatchRequest.currentVersion else { return }
        onHint?(hint)
    }
}

private final class OnceReply: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<Data, Error>?

    init(_ continuation: CheckedContinuation<Data, Error>) {
        self.continuation = continuation
    }

    func resume(returning data: Data) {
        let target: CheckedContinuation<Data, Error>? = lock.withLock {
            defer { continuation = nil }
            return continuation
        }
        target?.resume(returning: data)
    }

    func resume(throwing error: Error) {
        let target: CheckedContinuation<Data, Error>? = lock.withLock {
            defer { continuation = nil }
            return continuation
        }
        target?.resume(throwing: error)
    }
}
