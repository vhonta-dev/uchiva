import Foundation
import Observation
import UchivaCore

struct ProfileStatsSummary: Decodable, Equatable, Sendable {
    struct Streak: Decodable, Equatable, Sendable {
        let outcome: String
        let count: Int

        var isWin: Bool { outcome == "win" }
    }

    let wins: Int
    let losses: Int
    let totalGames: Int
    let winRate: Double?
    let currentStreak: Streak?
    let recentForm: [String]
}

@MainActor
@Observable
final class ProfileStatsStore {
    let session: SessionStore
    private(set) var summary: ProfileStatsSummary?
    private(set) var loading = false
    private(set) var lastError: Error?

    @ObservationIgnored private var loadRevision = 0
    @ObservationIgnored private var loadedScope: UUID?

    init(session: SessionStore) {
        self.session = session
    }

    func clear() {
        loadRevision += 1
        loadedScope = nil
        summary = nil
        loading = false
        lastError = nil
    }

    func load() async {
        guard let scope = session.scope else {
            clear()
            return
        }
        if loadedScope != scope {
            summary = nil
            lastError = nil
            loadedScope = scope
        }
        loadRevision += 1
        let requested = loadRevision
        loading = true
        defer {
            if requested == loadRevision && session.scope == scope {
                loading = false
            }
        }
        do {
            let result: ProfileStatsSummary = try await session.authorized {
                try await session.api.get("/api/stats/summary", token: $0)
            }
            guard !Task.isCancelled, requested == loadRevision, session.scope == scope else { return }
            summary = result
            lastError = nil
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled, requested == loadRevision, session.scope == scope else { return }
            lastError = error
        }
    }
}
