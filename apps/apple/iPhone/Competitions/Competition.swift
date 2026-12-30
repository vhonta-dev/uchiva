import Foundation
import UchivaCore

enum ServeStrategy: String, Codable, CaseIterable, Identifiable {
    case alternate, previousWinner = "previous-winner", random = "random-each-game"

    var id: String { rawValue }

    func localizedTitle(locale: Locale) -> String {
        switch self {
        case .alternate: localized("serve.alternate", locale: locale)
        case .previousWinner: localized("serve.previous_winner", locale: locale)
        case .random: localized("serve.random", locale: locale)
        }
    }
}

struct Competition: Decodable, Identifiable {
    let id: String
    let name: String
    let organizer: Player?
    let roster: [Player]
    let status: String
    let firstServeStrategy: ServeStrategy?
    let games: [CompetitionGame]?
    let revision: Int?

    var isOpen: Bool { status == "open" }

    func successor(of game: CompetitionGame) -> CompetitionGame? {
        games?.first(where: { $0.rematchOfId == game.id })
    }

    func playerName(_ id: String, locale: Locale = currentAppLocale()) -> String {
        roster.first(where: { $0.id == id })?.displayName
            ?? localized("common.player_fallback", locale: locale)
    }

    func applying(_ committed: CompetitionGame, fallbackHistory: CompetitionGame.History? = nil) -> Competition {
        let nextRevision = committed.competitionRevision.map { max(revision ?? 0, $0) } ?? revision
        var updatedGames = games ?? []
        if let index = updatedGames.firstIndex(where: { $0.id == committed.id }) {
            let existing = updatedGames[index]
            let resolvedHistory = committed.history
                ?? fallbackHistory
                ?? ((committed.historyVersion == existing.history?.version
                    && committed.modeVersion == existing.modeVersion
                    && committed.creatorId == existing.creatorId) ? existing.history : nil)
            updatedGames[index] = committed.with(history: resolvedHistory)
        } else {
            updatedGames.insert(committed.with(history: committed.history ?? fallbackHistory), at: 0)
        }
        return Competition(
            id: id,
            name: name,
            organizer: organizer,
            roster: roster,
            status: status,
            firstServeStrategy: firstServeStrategy,
            games: updatedGames,
            revision: nextRevision
        )
    }
}

struct CompetitionGame: Decodable, Identifiable {
    enum Status: String, Decodable { case live = "in_progress", finished, abandoned }

    struct Score: Decodable, Identifiable {
        let id: String
        let score: Int
    }

    struct History: Decodable {
        let version: Int
        let undo: Correction?
        let redo: Correction?
    }

    struct Correction: Decodable {
        let targetId: String
        let label: String
        let kind: String?
        let playerName: String?

        init(targetId: String, label: String, kind: String? = nil, playerName: String? = nil) {
            self.targetId = targetId
            self.label = label
            self.kind = kind
            self.playerName = playerName
        }

        func localizedLabel(locale: Locale) -> String {
            if kind == "abandon" || (kind == nil && label == "Abandon game") {
                return localized("game.abandon_game", locale: locale)
            }
            if kind == "award_point" {
                if let playerName, !playerName.isEmpty {
                    return localized("game.correction.point_for \(playerName)", locale: locale)
                }
            } else if kind == nil, label.hasPrefix("Point for ") {
                let extracted = String(label.dropFirst("Point for ".count))
                if !extracted.isEmpty {
                    return localized("game.correction.point_for \(extracted)", locale: locale)
                }
            }
            return label
        }
    }

    let id: String
    let creatorId: String
    let target: Int
    let status: Status
    let tied: Bool
    let winnerId: String?
    let createdAt: String
    let endedAt: String?
    let rematchOfId: String?
    let createdRevision: Int?
    let competitionRevision: Int?
    let historyVersion: Int?
    let history: History?
    let dismissalRevision: Int?
    let firstServerId: String?
    let switchHands: Bool?
    let scoringMode: ScoringMode?
    let modeVersion: Int?

    var twoWatch: Bool { scoringMode == .twoWatch }
    var isCourtside: Bool { scoringMode == .courtside }
    let players: [Score]

    func with(history: History?) -> CompetitionGame {
        CompetitionGame(
            id: id,
            creatorId: creatorId,
            target: target,
            status: status,
            tied: tied,
            winnerId: winnerId,
            createdAt: createdAt,
            endedAt: endedAt,
            rematchOfId: rematchOfId,
            createdRevision: createdRevision,
            competitionRevision: competitionRevision,
            historyVersion: historyVersion,
            history: history,
            dismissalRevision: dismissalRevision,
            firstServerId: firstServerId,
            switchHands: switchHands,
            scoringMode: scoringMode,
            modeVersion: modeVersion,
            players: players
        )
    }

    var nextServer: String? {
        guard status == .live else { return nil }
        return ScoringRules.nextServer(first: firstServerId, players: players.map(\.id), scores: players.map(\.score), target: target)
    }

    func result(in competition: Competition, locale: Locale = currentAppLocale()) -> String {
        switch status {
        case .live:
            return localized("game.status.live", locale: locale)
        case .abandoned:
            return localized("game.status.abandoned", locale: locale)
        case .finished:
            if let winnerId {
                return localized("game.status.winner \(competition.playerName(winnerId, locale: locale))", locale: locale)
            }
            return localized(tied ? "game.status.tied" : "game.status.finished", locale: locale)
        }
    }
}

extension GameReference {
    var path: String { "/api/competitions/\(competitionId)/games/\(gameId)" }
}

struct RallyHistory: Decodable {
    struct Rally: Decodable {
        let playerId: String
        let scores: [String: Int]
    }

    let gameId: String
    let historyVersion: Int
    let rallies: [Rally]
}

struct GameCommand: Equatable {
    enum Action: String {
        case points, undo, redo, scorer, abandon, rematch, dismiss
        case scoringMode = "scoring-mode"

        func localizedLabel(locale: Locale) -> String {
            switch self {
            case .points: localized("game.plus_one_point", locale: locale)
            case .undo: localized("game.undo", locale: locale)
            case .redo: localized("game.redo", locale: locale)
            case .scorer: localized("game.take_over_scoring", locale: locale)
            case .abandon: localized("game.abandon_game", locale: locale)
            case .rematch: localized("game.rematch", locale: locale)
            case .dismiss: localized("game.finish", locale: locale)
            case .scoringMode: localized("game_setup.scoring", locale: locale)
            }
        }

        func localizedRetryLabel(locale: Locale) -> String {
            switch self {
            case .points: localized("game.retry_action.points", locale: locale)
            case .undo: localized("game.retry_action.undo", locale: locale)
            case .redo: localized("game.retry_action.redo", locale: locale)
            case .scorer: localized("game.retry_action.scorer", locale: locale)
            case .abandon: localized("game.retry_action.abandon", locale: locale)
            case .rematch: localized("game.retry_action.rematch", locale: locale)
            case .dismiss: localized("game.retry_action.dismiss", locale: locale)
            case .scoringMode: localized("game.retry_action.scoring_mode", locale: locale)
            }
        }
    }

    struct Body: Encodable, Equatable {
        var playerId: String?
        var actionId: String?
        var targetId: String?
        var expectedSequence: Int?
        var expectedHistoryVersion: Int?
        var modeVersion: Int?
        var mode: ScoringMode?
    }

    let game: GameReference
    let action: Action
    let body: Body

    static func id() -> String { UUID().uuidString.lowercased() }
}
