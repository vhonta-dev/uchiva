import Foundation
import Observation
import UchivaCore
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

enum LiveActivityMode: String, CaseIterable, Identifiable {
    case auto
    case always
    case off

    var id: String { rawValue }

    func localizedTitle(locale: Locale) -> String {
        switch self {
        case .auto: localized("live_activity_mode.auto", locale: locale)
        case .always: localized("live_activity_mode.always", locale: locale)
        case .off: localized("live_activity_mode.off", locale: locale)
        }
    }
}

@MainActor
@Observable
final class LiveActivityManager {
    static let shared = LiveActivityManager()
    static let suppressionTTL: TimeInterval = 20 * 60
    private static let modeKey = "uchiva.liveActivityMode"

    private let defaults: UserDefaults
    private(set) var mode: LiveActivityMode
    private var suppressedGames: [GameReference: Date] = [:]
    private var lastSyncedState: [String: Data] = [:]
    private var isRunningTests: Bool {
        NSClassFromString("XCTestCase") != nil
    }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        let stored = defaults.string(forKey: Self.modeKey).flatMap(LiveActivityMode.init(rawValue:))
        self.mode = stored ?? .auto
    }

    func setMode(_ next: LiveActivityMode) {
        guard mode != next else { return }
        mode = next
        defaults.set(next.rawValue, forKey: Self.modeKey)
        switch next {
        case .off:
            endAll()
        case .auto:
            let now = Date()
            for (game, seenAt) in suppressedGames where now.timeIntervalSince(seenAt) < Self.suppressionTTL {
                endGame(game)
            }
        case .always:
            break
        }
    }

    func markWatchActive(for game: GameReference, at now: Date = .now) {
        suppressedGames[game] = now
        if mode == .auto {
            endGame(game)
        }
    }

    func clearWatchActive(for game: GameReference? = nil) {
        if let game {
            suppressedGames.removeValue(forKey: game)
        } else {
            suppressedGames.removeAll()
        }
    }

    func isSuppressed(_ game: GameReference, now: Date = .now) -> Bool {
        switch mode {
        case .off:
            return true
        case .always:
            return false
        case .auto:
            guard let seenAt = suppressedGames[game] else { return false }
            if now.timeIntervalSince(seenAt) >= Self.suppressionTTL {
                suppressedGames.removeValue(forKey: game)
                return false
            }
            return true
        }
    }

    func sync(competition: Competition, game: CompetitionGame, viewerId: String) {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        guard game.players.count >= 2 else { return }

        let ref = GameReference(competitionId: competition.id, gameId: game.id)
        let key = "\(competition.id):\(game.id)"
        let matching = Activity<UchivaLiveActivityAttributes>.activities.first {
            $0.attributes.competitionId == competition.id && $0.attributes.gameId == game.id
        }

        // Courtside games and watch-suppressed games never start or keep an iPhone Live Activity.
        if game.isCourtside || isSuppressed(ref) {
            if let matching {
                lastSyncedState.removeValue(forKey: key)
                Task { await matching.end(nil, dismissalPolicy: .immediate) }
            }
            return
        }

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
        let locale = LocaleStore.shared.effectiveLocale
        let languageCode = LocaleStore.shared.effectiveLanguage.code
        let finishInfo: (kind: String?, winner: String?, text: String?) = {
            guard !isLive else { return (nil, nil, nil) }
            switch game.status {
            case .abandoned:
                return ("abandoned", nil, localized("game.status.abandoned", locale: locale))
            case .finished:
                if let winnerId = game.winnerId {
                    let winnerName = competition.playerName(winnerId, locale: locale)
                    return ("winner", winnerName, localized("game.status.winner \(winnerName)", locale: locale))
                }
                if game.tied {
                    return ("tied", nil, localized("game.status.tied", locale: locale))
                }
                return ("finished", nil, localized("game.status.finished", locale: locale))
            case .live:
                return ("finished", nil, localized("game.status.finished", locale: locale))
            }
        }()

        let state = UchivaLiveActivityAttributes.ContentState(
            firstPlayerName: competition.playerName(ordered[0].id, locale: locale),
            secondPlayerName: competition.playerName(ordered[1].id, locale: locale),
            firstScore: ordered[0].score,
            secondScore: ordered[1].score,
            servingIndex: servingIndex,
            servesRemaining: serveTurn?.remaining ?? 0,
            servesTotal: serveTurn?.total ?? 0,
            switchHands: isLive && (game.switchHands == true),
            isMatchPoint: isMatchPoint,
            resultText: finishInfo.text,
            languageCode: languageCode,
            finishKind: finishInfo.kind,
            winnerName: finishInfo.winner
        )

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
        let key = "\(ref.competitionId):\(ref.gameId)"
        guard let matching = Activity<UchivaLiveActivityAttributes>.activities.first(where: {
            $0.attributes.competitionId == ref.competitionId && $0.attributes.gameId == ref.gameId
        }) else { return }

        if snapshot.isCourtside || isSuppressed(ref) {
            lastSyncedState.removeValue(forKey: key)
            Task { await matching.end(nil, dismissalPolicy: .immediate) }
            return
        }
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
        let locale = LocaleStore.shared.effectiveLocale
        let languageCode = LocaleStore.shared.effectiveLanguage.code
        let finishInfo: (kind: String?, winner: String?, text: String?) = {
            guard !isLive else { return (nil, nil, nil) }
            if let winnerId = snapshot.winnerId,
               let winner = snapshot.players.first(where: { $0.id == winnerId }) {
                return ("winner", winner.name, localized("game.status.winner \(winner.name)", locale: locale))
            }
            if snapshot.result == "Game abandoned" {
                return ("abandoned", nil, localized("game.status.abandoned", locale: locale))
            }
            if ScoringRules.hasWinner(scores, target: snapshot.target) {
                let winner = ordered[0].score > ordered[1].score ? ordered[0].name : ordered[1].name
                return ("winner", winner, localized("game.status.winner \(winner)", locale: locale))
            }
            return ("finished", nil, localized("game.status.finished", locale: locale))
        }()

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
            resultText: finishInfo.text,
            languageCode: languageCode,
            finishKind: finishInfo.kind,
            winnerName: finishInfo.winner
        )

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

    func updateLanguage(_ languageCode: String) {
        #if canImport(ActivityKit) && os(iOS)
        guard !isRunningTests else { return }
        for activity in Activity<UchivaLiveActivityAttributes>.activities {
            let current = activity.content.state
            guard current.languageCode != languageCode else { continue }
            let updated = UchivaLiveActivityAttributes.ContentState(
                firstPlayerName: current.firstPlayerName,
                secondPlayerName: current.secondPlayerName,
                firstScore: current.firstScore,
                secondScore: current.secondScore,
                servingIndex: current.servingIndex,
                servesRemaining: current.servesRemaining,
                servesTotal: current.servesTotal,
                switchHands: current.switchHands,
                isMatchPoint: current.isMatchPoint,
                resultText: current.resultText,
                languageCode: languageCode,
                finishKind: current.finishKind,
                winnerName: current.winnerName
            )
            let key = "\(activity.attributes.competitionId):\(activity.attributes.gameId)"
            lastSyncedState[key] = try? JSONEncoder().encode(updated)
            let content = ActivityContent(state: updated, staleDate: .now.addingTimeInterval(3600))
            Task { await activity.update(content) }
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
