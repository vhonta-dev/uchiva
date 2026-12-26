import Foundation
import UchivaCore

@MainActor
struct CompetitionClient {
    let session: SessionStore

    func list() async throws -> [Competition] {
        struct Result: Decodable { let competitions: [Competition] }
        let result: Result = try await session.authorized { try await session.api.get("/api/competitions", token: $0) }
        return result.competitions
    }

    func competition(_ id: String) async throws -> Competition {
        try await session.authorized { try await session.api.get("/api/competitions/\(id)", token: $0) }
    }

    func history(_ game: GameReference) async throws -> RallyHistory {
        try await session.authorized { try await session.api.get(game.path + "/history", token: $0) }
    }

    func create(
        _ name: String,
        playerIds: [String],
        operatorIds: [String] = [],
        guests: [String] = [],
        strategy: ServeStrategy
    ) async throws -> Competition {
        struct GuestInput: Encodable { let name: String }
        struct Input: Encodable {
            let name: String
            let playerIds: [String]
            let operatorIds: [String]
            let guests: [GuestInput]
            let firstServeStrategy: ServeStrategy
        }
        let input = Input(
            name: name,
            playerIds: playerIds.sorted(),
            operatorIds: operatorIds.sorted(),
            guests: guests.map { GuestInput(name: $0) },
            firstServeStrategy: strategy
        )
        return try await session.authorized { try await session.api.post("/api/competitions", body: input, token: $0) }
    }

    func joinAsOperator(_ competitionId: String) async throws -> Competition {
        try await session.authorized {
            try await session.api.post("/api/competitions/\(competitionId)/operators/join", body: [String: String](), token: $0)
        }
    }

    func leaveOperator(_ competitionId: String) async throws -> Competition {
        try await session.authorized {
            try await session.api.delete("/api/competitions/\(competitionId)/operators/me", token: $0)
        }
    }

    func addGuest(_ competitionId: String, name: String) async throws -> Competition {
        struct GuestInput: Encodable { let name: String }
        return try await session.authorized {
            try await session.api.post("/api/competitions/\(competitionId)/guests", body: GuestInput(name: name), token: $0)
        }
    }

    func start(_ competitionId: String, first: String, second: String, target: Int, scoringMode: ScoringMode) async throws -> CompetitionGame {
        struct Input: Encodable {
            let firstPlayerId: String
            let secondPlayerId: String
            let target: Int
            let scoringMode: ScoringMode
        }
        let input = Input(firstPlayerId: first, secondPlayerId: second, target: target, scoringMode: scoringMode)
        return try await session.authorized {
            try await session.api.post("/api/competitions/\(competitionId)/games", body: input, token: $0)
        }
    }

    func watchReadiness(_ competitionId: String, first: String, second: String) async throws -> Bool {
        struct Readiness: Decodable { let bothReady: Bool }
        let result: Readiness = try await session.authorized {
            try await session.api.get("/api/competitions/\(competitionId)/watch-readiness", token: $0, query: [
                URLQueryItem(name: "firstPlayerId", value: first), URLQueryItem(name: "secondPlayerId", value: second),
            ])
        }
        return result.bothReady
    }

    func reportWatchReadiness(_ ready: Bool) async throws {
        struct Report: Codable { let ready: Bool }
        let _: Report = try await session.authorized {
            try await session.api.post("/api/competitions/watch-readiness", body: Report(ready: ready), token: $0)
        }
    }

    func submit(_ command: GameCommand) async throws -> CompetitionGame {
        try await session.authorized {
            try await session.api.post(command.game.path + "/" + command.action.rawValue, body: command.body, token: $0)
        }
    }

    func submitScoreboard(_ command: GameCommand) async throws -> WatchSnapshot {
        try await session.authorized {
            try await session.api.post(
                command.game.path + "/" + command.action.rawValue,
                body: command.body,
                token: $0,
                query: [URLQueryItem(name: "view", value: "scoreboard")]
            )
        }
    }

    func end(_ competitionId: String) async throws -> Competition {
        try await session.authorized {
            try await session.api.post("/api/competitions/\(competitionId)/end", body: [String: String](), token: $0)
        }
    }

    func activeGames() async throws -> [WatchActiveGame] {
        struct Result: Decodable { let games: [WatchActiveGame] }
        let result: Result = try await session.authorized {
            try await session.api.get("/api/competitions/active-games", token: $0)
        }
        return result.games
    }

    func watchSetup() async throws -> [WatchCompetitionSetup] {
        struct Result: Decodable { let competitions: [WatchCompetitionSetup] }
        let result: Result = try await session.authorized {
            try await session.api.get("/api/competitions/watch-setup", token: $0)
        }
        return result.competitions
    }

    func createGameScoreboard(_ request: WatchCreateGameRequest, firstPlayerId: String) async throws -> WatchSnapshot {
        struct Input: Encodable {
            let firstPlayerId: String
            let secondPlayerId: String
            let target: Int
            let scoringMode: ScoringMode
            let actionId: String
        }
        let input = Input(
            firstPlayerId: firstPlayerId,
            secondPlayerId: request.opponentId,
            target: request.target,
            scoringMode: request.scoringMode,
            actionId: request.actionId
        )
        return try await session.authorized {
            try await session.api.post(
                "/api/competitions/\(request.competitionId)/games",
                body: input,
                token: $0,
                query: [URLQueryItem(name: "view", value: "scoreboard")]
            )
        }
    }

    func invitations() async throws -> [GameInvitation] {
        struct Result: Decodable { let invitations: [GameInvitation] }
        let result: Result = try await session.authorized { try await session.api.get("/api/game-invitations", token: $0) }
        return result.invitations
    }

    func acknowledge(_ id: String) async throws {
        _ = try await session.authorized { token in
            try await session.api.data(
                session.api.url("/api/game-invitations/\(id)/acknowledge"), token: token, body: Data("{}".utf8)
            )
        }
    }

    func observe(_ id: String, onEvent: @escaping @Sendable (CompetitionEvent) async -> Void) async throws {
        try await session.authorized { token in
            try await session.api.events("/api/competitions/\(id)/events", token: token, onEvent: onEvent)
        }
    }
}
