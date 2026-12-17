import Foundation
import UchivaCore
import Observation

@MainActor
@Observable
final class CompetitionStore {
    let client: CompetitionClient
    private let bridge: PhoneWatchBridge
    private(set) var summaries: [Competition]?
    private(set) var saved: [String: Competition] = [:]
    private(set) var invitations: [GameInvitation] = []
    private(set) var pending: GameCommand?
    private(set) var working = false
    private(set) var problem: String?
    private(set) var invitationProblem: String?

    private var reads: [String: Task<Competition, Error>] = [:]

    init(session: SessionStore, bridge: PhoneWatchBridge) {
        client = CompetitionClient(session: session)
        self.bridge = bridge
    }

    func list() async {
        do { summaries = try await client.list(); problem = nil }
        catch is CancellationError { }
        catch { problem = error.localizedDescription }
    }

    @discardableResult
    func refresh(_ id: String, atLeast revision: Int? = nil) async throws -> Competition {
        if let revision, let current = saved[id], (current.revision ?? 0) >= revision { return current }
        if let reading = reads[id] {
            _ = try? await reading.value
            if let current = saved[id], (current.revision ?? 0) >= (revision ?? 0) { return current }
        }
        let reading = Task { try await client.competition(id) }
        reads[id] = reading
        defer { reads[id] = nil }
        let updated = try await reading.value
        if let current = saved[id], (current.revision ?? 0) > (updated.revision ?? 0) { return current }
        saved[id] = updated
        return updated
    }

    func watch(_ id: String) async {
        await withTaskGroup(of: Void.self) { tasks in
            tasks.addTask { @MainActor in
                while !Task.isCancelled {
                    await self.refreshForDisplay(id)
                    guard self.saved[id]?.isOpen != false else { return }
                    try? await Task.sleep(for: .seconds(5))
                }
            }
            tasks.addTask { @MainActor in
                while !Task.isCancelled {
                    guard self.saved[id]?.isOpen != false else { return }
                    do {
                        try await self.client.observe(id) { revision in
                            await self.refreshForDisplay(id, atLeast: revision)
                        }
                    } catch { }
                    try? await Task.sleep(for: .seconds(3))
                }
            }
            await tasks.waitForAll()
        }
    }

    func refreshForDisplay(_ id: String, atLeast revision: Int? = nil) async {
        do { try await refresh(id, atLeast: revision); problem = nil }
        catch is CancellationError { }
        catch let failure as APIError where failure.status == 404 || failure.status == 403 {
            saved[id] = nil
            if pending?.game.competitionId == id { pending = nil }
            problem = failure.localizedDescription
        }
        catch { problem = error.localizedDescription }
    }

    func create(_ name: String, roster: Set<String>, strategy: ServeStrategy) async -> Competition? {
        await perform {
            let competition = try await client.create(name, roster: roster, strategy: strategy)
            saved[competition.id] = competition
            await list()
            return competition
        }
    }

    func start(_ competitionId: String, first: String, second: String, target: Int, scoringMode: ScoringMode) async -> GameReference? {
        await perform {
            let game = try await client.start(competitionId, first: first, second: second, target: target, scoringMode: scoringMode)
            let reference = GameReference(competitionId: competitionId, gameId: game.id)
            bridge.rememberCreated(reference)
            await refreshForDisplay(competitionId)
            return reference
        }
    }

    func end(_ competitionId: String) async {
        _ = await perform {
            let closed = try await client.end(competitionId)
            saved[competitionId] = closed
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
            if command.action == .rematch, committed.rematchOfId == command.game.gameId {
                bridge.rememberCreated(GameReference(competitionId: command.game.competitionId, gameId: committed.id))
            }
            bridge.publish(command.game, revision: nil)
            await refreshForDisplay(command.game.competitionId)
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
                    throw APIError(status: 404, code: nil, message: "This game is unavailable.")
                }
            }
            try await client.acknowledge(invitation.id)
            invitations.removeAll { $0.id == invitation.id }
            invitationProblem = nil
            return open ? invitation.game : nil
        } catch {
            invitationProblem = error.localizedDescription
            return nil
        }
    }

    func refreshInvitations() async {
        do { invitations = try await client.invitations(); invitationProblem = nil }
        catch is CancellationError { }
        catch { invitationProblem = error.localizedDescription }
    }

    private func perform<Value>(_ operation: () async throws -> Value) async -> Value? {
        guard !working else { return nil }
        working = true
        problem = nil
        defer { working = false }
        do { return try await operation() }
        catch is CancellationError { return nil }
        catch { problem = error.localizedDescription; return nil }
    }
}
