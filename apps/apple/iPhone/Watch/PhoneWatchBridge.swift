import Foundation
import Observation
import UchivaCore
import WatchConnectivity

@MainActor
@Observable
final class PhoneWatchBridge: NSObject, WCSessionDelegate {
    private struct Created: Codable {
        let account: WatchAccount
        let game: GameReference
    }

    private let createdFile = URL.applicationSupportDirectory.appendingPathComponent("WatchCreatedGame.json")
    private let session: SessionStore
    private let client: CompetitionClient
    private let link: WCSession?
    private var observing: Task<Void, Never>?
    private var observedGame: GameReference?
    private(set) var handoff: GameInvitation?

    init(session: SessionStore, activateConnectivity: Bool = true) {
        self.session = session
        self.client = CompetitionClient(session: session)
        link = activateConnectivity && WCSession.isSupported() ? .default : nil
        super.init()
        link?.delegate = self
        link?.activate()
    }

    func rememberCreated(_ game: GameReference) {
        guard let account, let data = try? JSONEncoder().encode(Created(account: account, game: game)) else { return }
        try? FileManager.default.createDirectory(at: createdFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: createdFile, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        publish(game, revision: nil)
    }

    func consumeHandoff() -> GameInvitation? {
        defer { handoff = nil }
        return handoff
    }

    func accountChanged() {
        observing?.cancel()
        observing = nil
        observedGame = nil
        handoff = nil
        if let created, created.account != account, session.hasRestored {
            try? FileManager.default.removeItem(at: createdFile)
        }
        publish(nil, revision: nil)
    }

    func publish(_ game: GameReference?, revision: Int?) {
        guard let link, session.hasRestored || account != nil,
              link.activationState == .activated, link.isPaired, link.isWatchAppInstalled,
              let data = try? JSONEncoder().encode(WatchHint(account: account, game: game, revision: revision))
        else { return }
        try? link.updateApplicationContext([WatchHint.contextKey: data])
    }

    private var account: WatchAccount? {
        guard let scope = session.scope, let player = session.player else { return nil }
        return WatchAccount(scope: scope, playerId: player.id)
    }

    private var created: Created? {
        guard let data = try? Data(contentsOf: createdFile) else { return nil }
        return try? JSONDecoder().decode(Created.self, from: data)
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        Task { @MainActor in publish(nil, revision: nil) }
    }

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) { }

    nonisolated func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }

    nonisolated func session(_ session: WCSession, didReceiveMessageData data: Data, replyHandler: @escaping (Data) -> Void) {
        Task { @MainActor in
            let reply = await receive(data)
            replyHandler((try? JSONEncoder().encode(reply)) ?? Data())
        }
    }

    func receive(_ data: Data) async -> WatchReply {
        guard data.count <= 16_384, let request = try? JSONDecoder().decode(WatchRequest.self, from: data),
              request.version == WatchRequest.currentVersion
        else { return WatchReply(status: .incompatible, message: "Update Uchiva on both devices.") }

        if account == nil { await session.restore() }
        guard let account else {
            if session.hasRestored {
                publish(nil, revision: nil)
                return WatchReply(status: .signedOut, message: "Sign in to Uchiva on iPhone.")
            }
            return WatchReply(status: .unavailable, message: "Open Uchiva on iPhone to restore your session.")
        }
        do {
            if request.operation == .offers {
                let invitations = try await client.invitations()
                let game = created?.account == account ? created?.game : nil
                guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
                var response = WatchReply(status: .ok, account: account)
                response.offers = WatchOffers(created: game, invitations: invitations)
                return response
            }

            guard request.account == account else { return WatchReply(status: .differentAccount, account: account) }
            guard let game = request.game, game.hasValidIDs else {
                return WatchReply(status: .rejected, account: account, message: "This game is unavailable.")
            }

            switch request.operation {
            case .offers:
                return WatchReply(status: .rejected, account: account)
            case .snapshot:
                let saved = try await snapshot(game, for: account)
                guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
                if saved.competitionOpen { observe(game, for: account) }
                var response = WatchReply(status: .ok, account: account)
                response.snapshot = saved
                return response
            case .command:
                guard let command = request.command, command.valid else {
                    return WatchReply(status: .rejected, account: account, message: "The watch action is invalid.")
                }
                return try await submit(command, game: game, account: account)
            case .openOnPhone:
                guard let invitation = try await client.invitations().first(where: {
                    $0.id == request.invitationId && $0.game == game
                }), self.account == account else {
                    return WatchReply(status: .missing, account: self.account, message: "This invitation is unavailable.")
                }
                handoff = invitation
                return WatchReply(status: .ok, account: account)
            }
        } catch let error as APIError {
            if self.account != account {
                publish(nil, revision: nil)
                return WatchReply(status: self.account == nil ? .signedOut : .differentAccount, account: self.account)
            }
            let status: WatchReply.Status
            switch error.status {
            case 404: status = .missing
            case 400, 403, 409, 422: status = .rejected
            default: status = .unavailable
            }
            return WatchReply(status: status, account: account, message: error.message)
        } catch {
            return WatchReply(status: .unavailable, account: self.account, message: "The iPhone could not reach Uchiva.")
        }
    }

    private func snapshot(_ game: GameReference, for account: WatchAccount) async throws -> WatchSnapshot {
        let saved: WatchSnapshot = try await session.authorized { try await session.api.get(game.path + "/scoreboard", token: $0) }
        guard saved.matches(game, account: account) else { throw URLError(.badServerResponse) }
        return saved
    }

    private func submit(_ command: WatchCommand, game: GameReference, account: WatchAccount) async throws -> WatchReply {
        let body: GameCommand.Body
        let action: GameCommand.Action
        switch command.action {
        case .point:
            body = .init(playerId: command.target, actionId: command.id)
            action = .points
        case .undo, .redo:
            body = .init(actionId: command.id, targetId: command.target, expectedSequence: command.version)
            action = command.action == .undo ? .undo : .redo
        case .takeover:
            body = .init()
            action = .scorer
        case .finish:
            body = .init(expectedHistoryVersion: command.version)
            action = .dismiss
        case .rematch:
            body = .init(actionId: command.id, expectedHistoryVersion: command.version)
            action = .rematch
        }

        let saved = try await client.submit(GameCommand(game: game, action: action, body: body))
        guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
        var response = WatchReply(status: .saved, account: account)
        response.actionId = command.id
        if action == .rematch {
            guard saved.rematchOfId == game.gameId, let revision = saved.createdRevision else { throw URLError(.badServerResponse) }
            response.successor = .init(gameId: saved.id, createdRevision: revision)
            rememberCreated(GameReference(competitionId: game.competitionId, gameId: saved.id))
        } else {
            guard saved.id == game.gameId else { throw URLError(.badServerResponse) }
            response.snapshot = try? await snapshot(game, for: account)
        }
        guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
        publish(game, revision: response.snapshot?.revision)
        return response
    }

    private func observe(_ game: GameReference, for account: WatchAccount) {
        guard link != nil, observedGame != game || observing == nil else { return }
        observing?.cancel()
        observedGame = game
        let client = self.client
        observing = Task { [weak self] in
            defer {
                if !Task.isCancelled {
                    self?.observing = nil
                    self?.observedGame = nil
                }
            }
            try? await client.observe(game.competitionId) { [weak self] revision in
                guard let self, self.account == account, !Task.isCancelled else { return }
                if let revision { self.publish(game, revision: revision) }
            }
        }
    }
}
