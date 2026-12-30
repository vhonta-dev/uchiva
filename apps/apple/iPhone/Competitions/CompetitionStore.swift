import Foundation
import UchivaCore
import Observation

@MainActor
@Observable
final class CompetitionStore {
    private struct Watcher {
        var count: Int
        let task: Task<Void, Never>
    }

    let client: CompetitionClient
    private let session: SessionStore
    private let bridge: PhoneWatchBridge
    private(set) var summaries: [Competition]?
    private(set) var saved: [String: Competition] = [:]
    private(set) var invitations: [GameInvitation] = []
    private(set) var pending: GameCommand?
    private(set) var working = false
    private(set) var lastProblem: Error?
    private(set) var lastInvitationProblem: Error?
    var courtsideLocked = false

    var problem: String? {
        lastProblem.map { localizedErrorText($0, locale: LocaleStore.shared.effectiveLocale) }
    }

    var invitationProblem: String? {
        lastInvitationProblem.map { localizedErrorText($0, locale: LocaleStore.shared.effectiveLocale) }
    }

    @ObservationIgnored private var reads: [String: Task<Competition, Error>] = [:]
    @ObservationIgnored private var watchers: [String: Watcher] = [:]
    @ObservationIgnored private var connectedStreams: Set<String> = []

    init(session: SessionStore, bridge: PhoneWatchBridge) {
        self.session = session
        client = CompetitionClient(session: session)
        self.bridge = bridge
    }

    func list() async {
        do { summaries = try await client.list(); lastProblem = nil }
        catch is CancellationError { }
        catch { lastProblem = error }
    }

    @discardableResult
    func refresh(_ id: String, atLeast revision: Int? = nil) async throws -> Competition {
        let viewerId = session.player?.id
        if let revision, let current = saved[id], (current.revision ?? 0) >= revision { return current }
        if let reading = reads[id] {
            _ = try? await reading.value
            if let current = saved[id], (current.revision ?? 0) >= (revision ?? 0) { return current }
        }
        let reading = Task { try await client.competition(id) }
        reads[id] = reading
        defer { reads[id] = nil }
        let updated = try await reading.value
        guard session.player?.id == viewerId else { throw CancellationError() }
        if let current = saved[id], (current.revision ?? 0) > (updated.revision ?? 0) { return current }
        let visible = Set((updated.games ?? []).map(\.id))
        for game in saved[id]?.games ?? [] where !visible.contains(game.id) {
            bridge.forget(GameReference(competitionId: id, gameId: game.id))
        }
        if let pending, pending.game.competitionId == id, !visible.contains(pending.game.gameId) {
            self.pending = nil
        }
        LiveActivityManager.shared.endUnavailable(competitionId: id, visibleGameIDs: visible)
        saved[id] = updated
        syncLiveActivities(for: updated)
        return updated
    }

    /// Ref-counted watcher ownership so navigating from CompetitionDetailView to
    /// GameScoreboard shares a single SSE stream and fallback poll loop.
    func watch(_ id: String) async {
        if var existing = watchers[id] {
            existing.count += 1
            watchers[id] = existing
        } else {
            let task = Task { [weak self] in
                guard let self else { return }
                await self.runWatcher(id)
            }
            watchers[id] = Watcher(count: 1, task: task)
        }
        defer {
            if var current = watchers[id] {
                current.count -= 1
                if current.count <= 0 {
                    current.task.cancel()
                    watchers[id] = nil
                    connectedStreams.remove(id)
                } else {
                    watchers[id] = current
                }
            }
        }
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(3600))
        }
    }

    private func runWatcher(_ id: String) async {
        if saved[id] == nil {
            await refreshForDisplay(id)
        }
        guard !Task.isCancelled, saved[id]?.isOpen == true else { return }

        await withTaskGroup(of: Void.self) { tasks in
            // Fallback 30s polling only runs while SSE is disconnected.
            tasks.addTask { @MainActor [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(30))
                    guard let self, !Task.isCancelled else { return }
                    guard self.saved[id]?.isOpen == true else { return }
                    if !self.connectedStreams.contains(id) {
                        await self.refreshForDisplay(id)
                    }
                }
            }

            // Primary SSE stream with capped exponential backoff (1s -> 2s -> 4s -> 8s -> 16s -> 30s).
            tasks.addTask { @MainActor [weak self] in
                var backoffSeconds = 1
                while !Task.isCancelled {
                    guard let self, self.saved[id]?.isOpen == true else { return }
                    do {
                        try await self.client.observe(id) { [weak self] event in
                            await MainActor.run {
                                guard let self else { return }
                                switch event {
                                case .ready(let revision):
                                    self.connectedStreams.insert(id)
                                    if let revision, let current = self.saved[id]?.revision, revision <= current {
                                        return
                                    }
                                    Task { await self.refreshForDisplay(id, atLeast: revision) }
                                case .heartbeat:
                                    self.connectedStreams.insert(id)
                                case .changed(let revision):
                                    if let current = self.saved[id]?.revision, revision <= current {
                                        return
                                    }
                                    Task { await self.refreshForDisplay(id, atLeast: revision) }
                                }
                            }
                        }
                    } catch let failure as APIError where failure.status == 404 {
                        await self.refreshForDisplay(id)
                        return
                    } catch { }
                    if self.connectedStreams.remove(id) != nil { backoffSeconds = 1 }
                    guard !Task.isCancelled, self.saved[id]?.isOpen == true else { return }
                    try? await Task.sleep(for: .seconds(backoffSeconds))
                    backoffSeconds = min(backoffSeconds * 2, 30)
                }
            }

            await tasks.waitForAll()
        }
    }

    func refreshForDisplay(_ id: String, atLeast revision: Int? = nil) async {
        let viewerId = session.player?.id
        do { try await refresh(id, atLeast: revision); lastProblem = nil }
        catch is CancellationError { }
        catch let failure as APIError where failure.status == 404 || failure.status == 403 {
            guard session.player?.id == viewerId else { return }
            for game in saved[id]?.games ?? [] {
                bridge.forget(GameReference(competitionId: id, gameId: game.id))
            }
            saved[id] = nil
            summaries?.removeAll(where: { $0.id == id })
            if pending?.game.competitionId == id { pending = nil }
            LiveActivityManager.shared.endUnavailable(competitionId: id, visibleGameIDs: [])
            lastProblem = APIError(
                status: failure.status,
                code: "COMPETITION_NOT_FOUND",
                message: "This competition is unavailable.",
                messageKey: "client.competition_unavailable"
            )
        }
        catch { lastProblem = error }
    }

    func create(
        _ name: String,
        playerIds: [String],
        operatorIds: [String] = [],
        guests: [String] = [],
        strategy: ServeStrategy
    ) async -> Competition? {
        await perform {
            let competition = try await client.create(
                name,
                playerIds: playerIds,
                operatorIds: operatorIds,
                guests: guests,
                strategy: strategy
            )
            saved[competition.id] = competition
            await list()
            return competition
        }
    }

    func joinAsOperator(_ competitionId: String) async {
        _ = await perform {
            let updated = try await client.joinAsOperator(competitionId)
            saved[competitionId] = updated
            await list()
        }
    }

    func leaveOperator(_ competitionId: String) async {
        _ = await perform {
            let updated = try await client.leaveOperator(competitionId)
            saved[competitionId] = updated
            await list()
        }
    }

    func addGuest(_ competitionId: String, name: String) async {
        _ = await perform {
            let updated = try await client.addGuest(competitionId, name: name)
            saved[competitionId] = updated
            await list()
        }
    }

    func start(_ competitionId: String, first: String, second: String, target: Int, scoringMode: ScoringMode) async -> GameReference? {
        await perform {
            let game = try await client.start(competitionId, first: first, second: second, target: target, scoringMode: scoringMode)
            let reference = GameReference(competitionId: competitionId, gameId: game.id)
            if let current = saved[competitionId], game.competitionRevision != nil {
                let initialHistory = game.historyVersion.map {
                    CompetitionGame.History(version: $0, undo: nil, redo: nil)
                }
                saved[competitionId] = current.applying(game, fallbackHistory: initialHistory)
            } else {
                await refreshForDisplay(competitionId)
            }
            if game.scoringMode != .courtside {
                bridge.rememberCreated(reference)
            }
            return reference
        }
    }

    func end(_ competitionId: String) async {
        _ = await perform {
            let closed = try await client.end(competitionId)
            saved[competitionId] = closed
            syncLiveActivities(for: closed)
        }
    }

    func submit(_ command: GameCommand) async -> CompetitionGame? {
        guard pending == nil || pending == command else { return nil }
        return await perform {
            if command.body.actionId != nil { pending = command }
            let committed: CompetitionGame
            do {
                committed = try await client.submit(command)
                pending = nil
            } catch let error as APIError where (400..<500).contains(error.status) {
                pending = nil
                await refreshForDisplay(command.game.competitionId)
                throw error
            }
            if command.action == .rematch, committed.rematchOfId == command.game.gameId,
               committed.scoringMode != .courtside {
                bridge.rememberCreated(GameReference(competitionId: command.game.competitionId, gameId: committed.id))
            }
            if committed.scoringMode != .courtside {
                courtsideLocked = false
            }

            let competitionId = command.game.competitionId
            var needsRefresh = committed.competitionRevision == nil
            if let current = saved[competitionId] {
                let synthesizedHistory: CompetitionGame.History?
                if command.action == .points,
                   committed.history == nil,
                   let version = committed.historyVersion,
                   let actionId = command.body.actionId,
                   let playerId = command.body.playerId {
                    let name = current.playerName(playerId)
                    synthesizedHistory = CompetitionGame.History(
                        version: version,
                        undo: .init(
                            targetId: actionId,
                            label: "Point for \(name)",
                            kind: "award_point",
                            playerName: name
                        ),
                        redo: nil
                    )
                } else {
                    synthesizedHistory = nil
                }
                let updated = current.applying(committed, fallbackHistory: synthesizedHistory)
                saved[competitionId] = updated
                if let savedGame = updated.games?.first(where: { $0.id == committed.id }) {
                    if let viewerId = session.player?.id {
                        LiveActivityManager.shared.sync(competition: updated, game: savedGame, viewerId: viewerId)
                    }
                }
                switch command.action {
                case .points, .undo, .redo, .dismiss:
                    break
                case .abandon, .scorer, .scoringMode, .rematch:
                    needsRefresh = true
                }
            } else {
                needsRefresh = true
            }

            if committed.scoringMode != .courtside {
                bridge.publish(command.game, revision: committed.competitionRevision)
            }
            if needsRefresh {
                await refreshForDisplay(competitionId)
            }
            return committed
        }
    }

    func pollInvitations() async {
        while !Task.isCancelled {
            await refreshInvitations()
            try? await Task.sleep(for: .seconds(5))
        }
    }

    func acknowledge(_ invitation: GameInvitation, open: Bool) async -> GameReference? {
        do {
            if open {
                let competition = try await refresh(invitation.competitionId)
                guard competition.games?.contains(where: { $0.id == invitation.gameId }) == true else {
                    throw APIError(
                        status: 404,
                        code: "COMPETITION_GAME_NOT_FOUND",
                        message: "This game is unavailable.",
                        messageKey: "client.game_unavailable"
                    )
                }
            }
            try await client.acknowledge(invitation.id)
            invitations.removeAll { $0.id == invitation.id }
            lastInvitationProblem = nil
            return open ? invitation.game : nil
        } catch {
            lastInvitationProblem = error
            return nil
        }
    }

    func refreshInvitations() async {
        do { invitations = try await client.invitations(); lastInvitationProblem = nil }
        catch is CancellationError { }
        catch { lastInvitationProblem = error }
    }

    private func syncLiveActivities(for competition: Competition) {
        guard let viewerId = session.player?.id, let games = competition.games else { return }
        for game in games {
            if game.status == .live {
                if !game.isCourtside, game.creatorId == viewerId || game.players.contains(where: { $0.id == viewerId }) {
                    LiveActivityManager.shared.sync(competition: competition, game: game, viewerId: viewerId)
                }
            } else if game.status == .finished || game.status == .abandoned {
                LiveActivityManager.shared.sync(competition: competition, game: game, viewerId: viewerId)
            }
        }
    }

    private func perform<Value>(_ operation: () async throws -> Value) async -> Value? {
        guard !working else { return nil }
        working = true
        lastProblem = nil
        defer { working = false }
        do { return try await operation() }
        catch is CancellationError { return nil }
        catch { lastProblem = error; return nil }
    }
}
