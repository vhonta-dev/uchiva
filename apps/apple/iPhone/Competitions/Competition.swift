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
    let historyVersion: Int?
    let history: History?
    let dismissalRevision: Int?
    let firstServerId: String?
    let switchHands: Bool?
    let players: [Score]

    var nextServer: String? {
        guard status == .live else { return nil }
        return ScoringRules.nextServer(first: firstServerId, players: players.map(\.id), scores: players.map(\.score), target: target)
    }

    func result(in competition: Competition) -> String {
        switch status {
        case .live: "In progress"
        case .abandoned: "Abandoned"
        case .finished: winnerId.map { "\(competition.playerName($0)) wins" } ?? (tied ? "Game tied" : "Game finished")
        }
    }
}

struct GameReference: Codable, Hashable {
    let competitionId: String
    let gameId: String

    var path: String { "/api/competitions/\(competitionId)/games/\(gameId)" }
}

struct GameInvitation: Codable, Identifiable, Equatable {
    let id: String
    let competitionId: String
    let competitionName: String
    let gameId: String

    var game: GameReference { GameReference(competitionId: competitionId, gameId: gameId) }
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

        var label: String {
            switch self {
            case .points: "Score point"
            case .undo: "Undo"
            case .redo: "Redo"
            case .scorer: "Take over scoring"
            case .abandon: "Abandon game"
            case .rematch: "Rematch"
            case .dismiss: "Finish"
            }
        }
    }

    struct Body: Encodable, Equatable {
        var playerId: String?
        var actionId: String?
        var targetId: String?
        var expectedSequence: Int?
        var expectedHistoryVersion: Int?
    }

    let game: GameReference
    let action: Action
    let body: Body

    static func id() -> String { UUID().uuidString.lowercased() }
}
