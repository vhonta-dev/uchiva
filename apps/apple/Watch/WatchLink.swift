import Foundation
import UchivaCore
import WatchConnectivity

@MainActor
final class WatchLink: NSObject, WCSessionDelegate {
    enum LinkError: Error { case incompatible }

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
        let data = try await withCheckedThrowingContinuation { (reply: CheckedContinuation<Data, Error>) in
            session.sendMessageData(payload) { reply.resume(returning: $0) } errorHandler: { reply.resume(throwing: $0) }
        }
        let response = try JSONDecoder().decode(WatchReply.self, from: data)
        guard response.version == WatchRequest.currentVersion else { throw LinkError.incompatible }
        return response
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

    private func received(_ data: Data?) {
        guard let data, let hint = try? JSONDecoder().decode(WatchHint.self, from: data),
              hint.version == WatchRequest.currentVersion else { return }
        onHint?(hint)
    }
}
