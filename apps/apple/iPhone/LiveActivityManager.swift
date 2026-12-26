import Foundation
import UchivaCore
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

@MainActor
final class LiveActivityManager {
    static let shared = LiveActivityManager()

    private var lastSyncedState: [String: Data] = [:]
    private var isRunningTests: Bool {
        NSClassFromString("XCTestCase") != nil
    }

    private init() {}

    func sync(competition: Competition, game: CompetitionGame, viewerId: String) {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        guard game.players.count >= 2 else { return }

        // Place viewer first (cranberry leading side) when participating; otherwise keep API order.
        let ordered: [CompetitionGame.Score]
        if let viewerScore = game.players.first(where: { $0.id == viewerId }),
           let opponentScore = game.players.first(where: { $0.id != viewerId }) {
            ordered = [viewerScore, opponentScore]
        } else {
            ordered = Array(game.players.prefix(2))
        }

        let isLive = competition.isOpen && game.status == .live
        let scores = ordered.map(\.score)
        let nextServerId = isLive ? game.nextServer : nil
        let servingIndex = nextServerId.flatMap { server in ordered.firstIndex(where: { $0.id == server }) }
        let serveTurn = isLive ? ScoringRules.serveTurn(scores, target: game.target) : nil
        let isMatchPoint = isLive ? ScoringRules.isMatchPoint(scores, target: game.target) : false
        let resultText = isLive ? nil : game.result(in: competition)

        let state = UchivaLiveActivityAttributes.ContentState(
            firstPlayerName: competition.playerName(ordered[0].id),
            secondPlayerName: competition.playerName(ordered[1].id),
            firstScore: ordered[0].score,
            secondScore: ordered[1].score,
            servingIndex: servingIndex,
            servesRemaining: serveTurn?.remaining ?? 0,
            servesTotal: serveTurn?.total ?? 0,
            switchHands: isLive && (game.switchHands == true),
            isMatchPoint: isMatchPoint,
            resultText: resultText
        )

        let key = "\(competition.id):\(game.id)"
        let matching = Activity<UchivaLiveActivityAttributes>.activities.first {
            $0.attributes.competitionId == competition.id && $0.attributes.gameId == game.id
        }

        // Courtside games never start or replace another match's Live Activity.
        if game.isCourtside {
            if let matching {
                lastSyncedState.removeValue(forKey: key)
                Task { await matching.end(nil, dismissalPolicy: .immediate) }
            }
            return
        }

        if !isLive {
            guard let matching else { return }
            let dismissNow = game.dismissalRevision != nil || game.status == .abandoned || !competition.isOpen
            let policy: ActivityUIDismissalPolicy = dismissNow ? .immediate : .after(.now.addingTimeInterval(20))
            lastSyncedState.removeValue(forKey: key)
            Task {
                await matching.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: policy)
            }
            return
        }

        let encoded = try? JSONEncoder().encode(state)
        if let matching {
            if let encoded, lastSyncedState[key] == encoded { return }
            lastSyncedState[key] = encoded
            let content = ActivityContent(state: state, staleDate: .now.addingTimeInterval(3600))
            Task { await matching.update(content) }
            return
        }

        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let startedAt = parseTimestamp(game.createdAt) ?? .now
        let attributes = UchivaLiveActivityAttributes(
            competitionId: competition.id,
            gameId: game.id,
            competitionName: competition.name,
            target: game.target,
            startedAt: startedAt
        )
        let content = ActivityContent(state: state, staleDate: .now.addingTimeInterval(3600))
        lastSyncedState[key] = encoded

        // End any stale activities for other matches before starting the current one.
        let others = Activity<UchivaLiveActivityAttributes>.activities.filter {
            $0.attributes.competitionId != competition.id || $0.attributes.gameId != game.id
        }
        if !others.isEmpty {
            Task {
                for stale in others {
                    await stale.end(nil, dismissalPolicy: .immediate)
                }
            }
        }

        _ = try? Activity<UchivaLiveActivityAttributes>.request(
            attributes: attributes,
            content: content,
            pushType: nil
        )
        #endif
    }

    /// Updates an already-running Live Activity when score changes arrive from Apple Watch.
    func sync(snapshot: WatchSnapshot) {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        let ref = snapshot.game.reference
        guard let matching = Activity<UchivaLiveActivityAttributes>.activities.first(where: {
            $0.attributes.competitionId == ref.competitionId && $0.attributes.gameId == ref.gameId
        }) else { return }
        guard snapshot.players.count >= 2 else { return }

        let ordered: [WatchSnapshot.Score]
        if let wearer = snapshot.players.first(where: { $0.id == snapshot.game.accountId }),
           let opponent = snapshot.players.first(where: { $0.id != wearer.id }) {
            ordered = [wearer, opponent]
        } else {
            ordered = Array(snapshot.players.prefix(2))
        }

        let isLive = snapshot.competitionOpen && snapshot.result == nil
        let scores = ordered.map(\.score)
        let nextServerId = isLive
            ? ScoringRules.nextServer(
                first: snapshot.firstServerId,
                players: ordered.map(\.id),
                scores: scores,
                target: snapshot.target
            )
            : nil
        let servingIndex = nextServerId.flatMap { server in ordered.firstIndex(where: { $0.id == server }) }
        let serveTurn = isLive ? ScoringRules.serveTurn(scores, target: snapshot.target) : nil
        let isMatchPoint = isLive ? ScoringRules.isMatchPoint(scores, target: snapshot.target) : false

        let state = UchivaLiveActivityAttributes.ContentState(
            firstPlayerName: ordered[0].name,
            secondPlayerName: ordered[1].name,
            firstScore: ordered[0].score,
            secondScore: ordered[1].score,
            servingIndex: servingIndex,
            servesRemaining: serveTurn?.remaining ?? 0,
            servesTotal: serveTurn?.total ?? 0,
            switchHands: isLive && ScoringRules.switchHands(scores, target: snapshot.target),
            isMatchPoint: isMatchPoint,
            resultText: isLive ? nil : (snapshot.result ?? "Game finished")
        )

        let key = "\(ref.competitionId):\(ref.gameId)"
        if snapshot.isCourtside {
            lastSyncedState.removeValue(forKey: key)
            Task { await matching.end(nil, dismissalPolicy: .immediate) }
            return
        }
        if !isLive {
            let policy: ActivityUIDismissalPolicy = snapshot.dismissalRevision != nil || !snapshot.competitionOpen
                ? .immediate : .after(.now.addingTimeInterval(20))
            lastSyncedState.removeValue(forKey: key)
            Task {
                await matching.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: policy)
            }
            return
        }

        let encoded = try? JSONEncoder().encode(state)
        if let encoded, lastSyncedState[key] == encoded { return }
        lastSyncedState[key] = encoded
        let content = ActivityContent(state: state, staleDate: .now.addingTimeInterval(3600))
        Task { await matching.update(content) }
        #endif
    }

    func endUnavailable(competitionId: String, visibleGameIDs: Set<String>) {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        for activity in Activity<UchivaLiveActivityAttributes>.activities
        where activity.attributes.competitionId == competitionId && !visibleGameIDs.contains(activity.attributes.gameId) {
            lastSyncedState.removeValue(forKey: "\(competitionId):\(activity.attributes.gameId)")
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
        }
        #endif
    }

    func endGame(_ game: GameReference) {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        lastSyncedState.removeValue(forKey: "\(game.competitionId):\(game.gameId)")
        for activity in Activity<UchivaLiveActivityAttributes>.activities
        where activity.attributes.competitionId == game.competitionId && activity.attributes.gameId == game.gameId {
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
        }
        #endif
    }

    func endAll() {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        lastSyncedState.removeAll()
        let active = Activity<UchivaLiveActivityAttributes>.activities
        guard !active.isEmpty else { return }
        Task {
            for activity in active {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
        #endif
    }

    private func parseTimestamp(_ value: String) -> Date? {
        (try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true))) ??
        (try? Date(value, strategy: .iso8601))
    }
}
