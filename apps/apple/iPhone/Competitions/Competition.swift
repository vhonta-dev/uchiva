import Foundation
import UchivaCore

enum ServeStrategy: String, Codable, CaseIterable, Identifiable {
    case alternate, previousWinner = "previous-winner", random = "random-each-game"

    var id: String { rawValue }
    var title: String {
        switch self {
        case .alternate: "Alternate"
        case .previousWinner: "Previous winner"
        case .random: "Random each game"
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

    func playerName(_ id: String) -> String {
        roster.first(where: { $0.id == id })?.displayName ?? "Player"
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

    func result(in competition: Competition) -> String {
        switch status {
        case .live: "Live"
        case .abandoned: "Abandoned"
        case .finished: winnerId.map { "\(competition.playerName($0)) wins" } ?? (tied ? "Game tied" : "Game finished")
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

        var label: String {
            switch self {
            case .points: "Score point"
            case .undo: "Undo"
            case .redo: "Redo"
            case .scorer: "Take over scoring"
            case .abandon: "Abandon game"
            case .rematch: "Rematch"
            case .dismiss: "Finish"
            case .scoringMode: "Change scoring mode"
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
