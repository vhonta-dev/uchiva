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
    @ObservationIgnored private var observing: Task<Void, Never>?
    @ObservationIgnored private var observedGame: GameReference?
    @ObservationIgnored private var pushTask: Task<Void, Never>?
    @ObservationIgnored private var pendingPushRevision: Int?
    @ObservationIgnored private var lastPublishedRevision: [GameReference: Int] = [:]
    @ObservationIgnored private var compatibleWatchSeen: Date?
    @ObservationIgnored private var lastReadinessReport: (account: WatchAccount, ready: Bool, when: Date)?
    @ObservationIgnored private var reportingReadiness = false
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

    func forget(_ game: GameReference) {
        if created?.game == game { try? FileManager.default.removeItem(at: createdFile) }
        if handoff?.game == game { handoff = nil }
        lastPublishedRevision.removeValue(forKey: game)
        LiveActivityManager.shared.clearWatchActive(for: game)
        if observedGame == game {
            observing?.cancel()
            observing = nil
            pushTask?.cancel()
            pushTask = nil
            pendingPushRevision = nil
            observedGame = nil
        }
    }

    func accountChanged() {
        observing?.cancel()
        observing = nil
        pushTask?.cancel()
        pushTask = nil
        pendingPushRevision = nil
        observedGame = nil
        lastPublishedRevision.removeAll()
        handoff = nil
        lastReadinessReport = nil
        LiveActivityManager.shared.clearWatchActive(for: nil)
        if let created, created.account != account, session.hasRestored {
            try? FileManager.default.removeItem(at: createdFile)
        }
        publish(nil, revision: nil)
    }

    func publish(_ game: GameReference?, revision: Int?, snapshot: WatchSnapshot? = nil) {
        if let game, let revision {
            lastPublishedRevision[game] = max(lastPublishedRevision[game] ?? -1, revision)
        }
        guard let link, session.hasRestored || account != nil,
              link.activationState == .activated, link.isPaired, link.isWatchAppInstalled,
              let data = try? JSONEncoder().encode(WatchHint(account: account, game: game, revision: revision, snapshot: snapshot))
        else { return }
        try? link.updateApplicationContext([WatchHint.contextKey: data])
        if snapshot != nil, link.isReachable {
            link.sendMessageData(data, replyHandler: nil, errorHandler: nil)
        }
    }

    func reportWatchReadiness() async {
        guard let link, link.activationState == .activated, let account, !reportingReadiness else { return }
        let now = Date()
        let announcement = link.receivedApplicationContext[WatchRequest.readinessContextKey] as? Double
        let announcedAt = announcement.map { Date(timeIntervalSince1970: $0) }
        let evidence = [compatibleWatchSeen, announcedAt].compactMap { $0 }.max()
        let ready = link.isPaired && link.isWatchAppInstalled && (evidence.map {
            (-30.0..<600.0).contains(now.timeIntervalSince($0))
        } ?? false)
        // Only POST when readiness changes or approaches the 15-minute server TTL (>10m).
        if let last = lastReadinessReport, last.account == account, last.ready == ready,
           now.timeIntervalSince(last.when) < 600 { return }
        reportingReadiness = true
        defer { reportingReadiness = false }
        do {
            try await client.reportWatchReadiness(ready)
            if self.account == account { lastReadinessReport = (account, ready, now) }
        } catch { }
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
        Task { @MainActor in
            publish(nil, revision: nil)
            await reportWatchReadiness()
        }
    }

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {
        Task { @MainActor in compatibleWatchSeen = nil }
    }

    nonisolated func sessionWatchStateDidChange(_ session: WCSession) {
        Task { @MainActor in
            if !session.isPaired || !session.isWatchAppInstalled { compatibleWatchSeen = nil }
            await reportWatchReadiness()
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        Task { @MainActor in await reportWatchReadiness() }
    }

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
        else {
            return WatchReply(
                status: .incompatible,
                message: "Update Uchiva on both devices.",
                code: "WATCH_INCOMPATIBLE",
                messageKey: "watch.status.update_both_devices"
            )
        }

        if account == nil { await session.restore() }
        guard let account else {
            if session.hasRestored {
                publish(nil, revision: nil)
                return WatchReply(
                    status: .signedOut,
                    message: "Sign in to Uchiva on iPhone.",
                    code: "WATCH_SIGNED_OUT",
                    messageKey: "watch.status.sign_in_on_iphone"
                )
            }
            return WatchReply(
                status: .unavailable,
                message: "Open Uchiva on iPhone to restore your session.",
                code: "WATCH_SESSION_UNAVAILABLE",
                messageKey: "watch.status.open_iphone_restore"
            )
        }
        let protocolVersion = request.scoringProtocol ?? 0
        let modeAware = protocolVersion >= 2
        if modeAware && (request.operation == .offers || request.operation == .watchSetup || request.account == account) {
            compatibleWatchSeen = .now
            Task { await reportWatchReadiness() }
        }
        do {
            if request.operation == .offers {
                LiveActivityManager.shared.clearWatchActive(for: nil)
                async let activeGamesTask = fetchOptionalActiveGames()
                async let invitationsTask = client.invitations()
                async let setupTask = protocolVersion >= 5 ? fetchOptionalWatchSetup() : nil
                let (activeGames, invitations, openCompetitions) = try await (activeGamesTask, invitationsTask, setupTask)
                let game = activeGames == nil
                    ? (created?.account == account ? created?.game : nil)
                    : activeGames?.first?.game
                guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
                var response = WatchReply(status: .ok, account: account)
                response.offers = WatchOffers(
                    created: game,
                    invitations: invitations,
                    activeGames: activeGames,
                    openCompetitions: openCompetitions
                )
                return response
            }

            if request.operation == .watchSetup {
                guard request.account == nil || request.account == account else {
                    return WatchReply(status: .differentAccount, account: account)
                }
                let competitions = try await fetchOptionalWatchSetup() ?? []
                guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
                var response = WatchReply(status: .ok, account: account)
                response.competitions = competitions
                return response
            }

            guard request.account == account else { return WatchReply(status: .differentAccount, account: account) }

            if request.operation == .createGame {
                guard let createRequest = request.createGame, createRequest.valid else {
                    return WatchReply(
                        status: .rejected,
                        account: account,
                        message: "Choose a valid opponent and target.",
                        code: "INVALID_GAME_PLAYERS",
                        messageKey: "watch.error.choose_opponent_target"
                    )
                }
                let saved = try await client.createGameScoreboard(createRequest, firstPlayerId: account.playerId)
                guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
                let createdGame = saved.game.reference
                LiveActivityManager.shared.markWatchActive(for: createdGame)
                rememberCreated(createdGame)
                if saved.competitionOpen { observe(createdGame, for: account) }
                publish(createdGame, revision: saved.revision, snapshot: saved)
                var response = WatchReply(status: .saved, account: account)
                response.actionId = createRequest.actionId
                response.snapshot = saved
                return response
            }

            guard let game = request.game, game.hasValidIDs else {
                return WatchReply(
                    status: .rejected,
                    account: account,
                    message: "This game is unavailable.",
                    code: "COMPETITION_GAME_NOT_FOUND",
                    messageKey: "watch.feedback.game_unavailable"
                )
            }

            switch request.operation {
            case .offers, .watchSetup, .createGame:
                return WatchReply(status: .rejected, account: account)
            case .snapshot:
                let saved = try await snapshot(game, for: account)
                guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
                if saved.isCourtside, protocolVersion < 4 {
                    return WatchReply(
                        status: .rejected,
                        account: account,
                        message: "This game is scored on a courtside device.",
                        code: "COURTSIDE_ONLY",
                        messageKey: "watch.error.courtside_only"
                    )
                }
                if saved.isOperator, protocolVersion < 3 {
                    return WatchReply(
                        status: .rejected,
                        account: account,
                        message: "Update Uchiva on your watch to operate this game.",
                        code: "WATCH_UPDATE_REQUIRED",
                        messageKey: "watch.error.update_watch"
                    )
                }
                if !modeAware, (saved.modeVersion ?? 0) > 0 {
                    return WatchReply(
                        status: .rejected,
                        account: account,
                        message: "Update Uchiva on your watch to score this game.",
                        code: "WATCH_UPDATE_REQUIRED",
                        messageKey: "watch.error.update_watch"
                    )
                }
                lastPublishedRevision[game] = max(lastPublishedRevision[game] ?? -1, saved.revision)
                if saved.competitionOpen && saved.result == nil {
                    LiveActivityManager.shared.markWatchActive(for: game)
                }
                if saved.competitionOpen { observe(game, for: account) }
                LiveActivityManager.shared.sync(snapshot: saved)
                var response = WatchReply(status: .ok, account: account)
                response.snapshot = saved
                return response
            case .command:
                guard let command = request.command, command.valid else {
                    return WatchReply(
                        status: .rejected,
                        account: account,
                        message: "The watch action is invalid.",
                        code: "INVALID_INPUT",
                        messageKey: "watch.error.invalid_action"
                    )
                }
                LiveActivityManager.shared.markWatchActive(for: game)
                return try await submit(command, game: game, account: account)
            case .openOnPhone:
                guard let invitation = try await client.invitations().first(where: {
                    $0.id == request.invitationId && $0.game == game
                }), self.account == account else {
                    return WatchReply(
                        status: .missing,
                        account: self.account,
                        message: "This invitation is unavailable.",
                        code: "GAME_INVITATION_NOT_FOUND",
                        messageKey: "watch.feedback.invitation_failed"
                    )
                }
                handoff = invitation
                return WatchReply(status: .ok, account: account)
            }
        } catch let error as APIError {
            if self.account != account {
                publish(nil, revision: nil)
                return WatchReply(status: self.account == nil ? .signedOut : .differentAccount, account: self.account)
            }
            if let game = request.game,
               error.status == 404 || (request.operation == .snapshot && error.code == "NOT_GAME_PARTICIPANT") {
                forget(game)
                LiveActivityManager.shared.endGame(game)
                return WatchReply(
                    status: .missing,
                    account: account,
                    message: "This game is unavailable on the watch.",
                    code: error.code,
                    messageKey: error.messageKey ?? "watch.error.not_game_participant",
                    params: error.params
                )
            }
            let status: WatchReply.Status
            switch error.status {
            case 404: status = .missing
            case 400, 403, 409, 422: status = .rejected
            default: status = .unavailable
            }
            return WatchReply(
                status: status,
                account: account,
                message: error.message,
                code: error.code,
                messageKey: error.messageKey,
                params: error.params
            )
        } catch {
            return WatchReply(
                status: .unavailable,
                account: self.account,
                message: "The iPhone could not reach Uchiva.",
                code: "IPHONE_UNREACHABLE",
                messageKey: "watch.error.iphone_unreachable"
            )
        }
    }

    private func fetchOptionalActiveGames() async throws -> [WatchActiveGame]? {
        do {
            return try await client.activeGames()
        } catch let error as APIError where error.status == 404 {
            return nil // Older backend without active-game discovery.
        }
    }

    private func fetchOptionalWatchSetup() async throws -> [WatchCompetitionSetup]? {
        do {
            return try await client.watchSetup()
        } catch let error as APIError where error.status == 404 {
            return nil // Older backend without watch-setup endpoint.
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
            body = .init(playerId: command.target, actionId: command.id, expectedSequence: command.version, modeVersion: command.modeVersion)
            action = .points
        case .undo, .redo:
            body = .init(actionId: command.id, targetId: command.target, expectedSequence: command.version, modeVersion: command.modeVersion)
            action = command.action == .undo ? .undo : .redo
        case .takeover:
            body = .init(modeVersion: command.modeVersion)
            action = .scorer
        case .scoringMode:
            body = .init(actionId: command.id, modeVersion: command.modeVersion, mode: command.mode)
            action = .scoringMode
        case .abandon:
            body = .init()
            action = .abandon
        case .finish:
            body = .init(expectedHistoryVersion: command.version)
            action = .dismiss
        case .rematch:
            body = .init(actionId: command.id, expectedHistoryVersion: command.version)
            action = .rematch
        }

        let gameCommand = GameCommand(game: game, action: action, body: body)
        var response = WatchReply(status: .saved, account: account)
        response.actionId = command.id
        if action == .rematch {
            let saved = try await client.submit(gameCommand)
            guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
            guard saved.rematchOfId == game.gameId, let revision = saved.createdRevision else { throw URLError(.badServerResponse) }
            response.successor = .init(gameId: saved.id, createdRevision: revision)
            let nextGame = GameReference(competitionId: game.competitionId, gameId: saved.id)
            LiveActivityManager.shared.markWatchActive(for: nextGame)
            rememberCreated(nextGame)
        } else {
            let saved = try await client.submitScoreboard(gameCommand)
            guard self.account == account else { return WatchReply(status: .differentAccount, account: self.account) }
            guard saved.matches(game, account: account) else { throw URLError(.badServerResponse) }
            response.snapshot = saved
            LiveActivityManager.shared.sync(snapshot: saved)
            publish(game, revision: saved.revision, snapshot: saved)
        }
        return response
    }

    private func scheduleSnapshotPush(for game: GameReference, account: WatchAccount, revision: Int?) {
        if let revision {
            pendingPushRevision = max(pendingPushRevision ?? -1, revision)
        }
        guard pushTask == nil else { return }
        pushTask = Task { [weak self] in
            defer { self?.pushTask = nil }
            while let self, !Task.isCancelled, self.account == account, self.observedGame == game {
                let targetRevision = self.pendingPushRevision
                self.pendingPushRevision = nil
                do {
                    let saved = try await self.snapshot(game, for: account)
                    guard self.account == account, self.observedGame == game else { return }
                    LiveActivityManager.shared.sync(snapshot: saved)
                    self.publish(game, revision: saved.revision, snapshot: saved)
                } catch {
                    self.publish(game, revision: targetRevision)
                }
                if self.pendingPushRevision == nil { break }
            }
        }
    }

    private func observe(_ game: GameReference, for account: WatchAccount) {
        guard link != nil, observedGame != game || observing == nil else { return }
        observing?.cancel()
        pushTask?.cancel()
        pushTask = nil
        pendingPushRevision = nil
        observedGame = game
        let client = self.client
        observing = Task { [weak self] in
            defer {
                if !Task.isCancelled {
                    self?.observing = nil
                    self?.observedGame = nil
                }
            }
            try? await client.observe(game.competitionId) { [weak self] event in
                await MainActor.run {
                    guard let self, self.account == account, !Task.isCancelled else { return }
                    switch event {
                    case .changed(let revision):
                        if revision > (self.lastPublishedRevision[game] ?? -1) {
                            self.scheduleSnapshotPush(for: game, account: account, revision: revision)
                        }
                    case .ready(let revision):
                        if let revision {
                            if revision > (self.lastPublishedRevision[game] ?? -1) {
                                self.scheduleSnapshotPush(for: game, account: account, revision: revision)
                            }
                        } else {
                            self.scheduleSnapshotPush(for: game, account: account, revision: nil)
                        }
                    case .heartbeat:
                        break
                    }
                }
            }
        }
    }
}
