import Foundation
import Observation
import UchivaCore

enum FriendshipStatus: String, Decodable {
    case incoming, outgoing, friends
}

struct Friendship: Decodable {
    let playerId: String
    let status: FriendshipStatus
}

@MainActor
@Observable
final class Directory {
    let session: SessionStore
    private(set) var players: [Player]?
    private(set) var relationships: [String: FriendshipStatus] = [:]
    private(set) var problem: String?
    private(set) var saving = false

    init(session: SessionStore) { self.session = session }

    var friends: Set<String> { Set(relationships.filter { $0.value == .friends }.keys) }

    func load() async {
        struct PlayerList: Decodable { let players: [Player] }
        struct FriendList: Decodable { let relationships: [Friendship] }
        do {
            let list: PlayerList = try await session.authorized { try await session.api.get("/api/players", token: $0) }
            players = list.players
            let friends: FriendList = try await session.authorized {
                try await session.api.get("/api/me/friendships", token: $0)
            }
            relationships = Dictionary(friends.relationships.map { ($0.playerId, $0.status) }, uniquingKeysWith: { first, _ in first })
            problem = nil
        } catch is CancellationError { }
        catch { problem = error.localizedDescription }
    }

    func connect(_ player: Player, accept: Bool) async {
        await write {
            let endpoint = accept ? "accept" : "request"
            let saved: Friendship = try await session.authorized {
                try await session.api.post("/api/me/friendships/\(player.id)/\(endpoint)", body: [String: String](), token: $0)
            }
            relationships[saved.playerId] = saved.status
        }
    }

    func rename(_ name: String) async {
        await write {
            let updated: PlayerResponse = try await session.authorized {
                try await session.api.post("/api/me/profile", body: ["displayName": name], token: $0)
            }
            try apply(updated.player)
        }
    }

    func setAvatar(_ data: Data?) async {
        await write {
            let updated: PlayerResponse = try await session.authorized { token in
                if let data {
                    return try await session.api.decode(
                        session.api.url("/api/me/avatar"), token: token, body: data, contentType: "application/octet-stream"
                    )
                }
                return try await session.api.post("/api/me/avatar/remove", body: [String: String](), token: token)
            }
            try apply(updated.player)
        }
    }

    func avatar(_ path: String) async throws -> Data {
        guard path.wholeMatch(of: #/\/api\/players\/[a-f0-9-]{36}\/avatar\/[a-f0-9-]{36}\.webp/#) != nil
        else { throw URLError(.badURL) }
        return try await session.authorized { token in
            try await session.api.data(session.api.url(path), token: token, accept: "image/webp")
        }
    }

    private struct PlayerResponse: Decodable { let player: Player }

    private func apply(_ player: Player) throws {
        try session.updatePlayer(player)
        if let index = players?.firstIndex(where: { $0.id == player.id }) { players?[index] = player }
    }

    private func write(_ action: () async throws -> Void) async {
        guard !saving else { return }
        saving = true
        problem = nil
        defer { saving = false }
        do { try await action() }
        catch is CancellationError { }
        catch { problem = error.localizedDescription }
    }
}
