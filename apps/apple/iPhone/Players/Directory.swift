import Foundation
import Observation
import UchivaCore
import UIKit

enum FriendshipStatus: String, Decodable, Sendable {
    case incoming, outgoing, friends
}

struct Friendship: Decodable, Identifiable, Sendable {
    let playerId: String
    let displayName: String
    let status: FriendshipStatus

    var id: String { playerId }
    var player: Player { Player(id: playerId, displayName: displayName) }
}

@MainActor
@Observable
final class Directory {
    struct AvatarRequest: Hashable {
        let viewer: UUID
        let playerId: String
        let revision: Int
    }

    let session: SessionStore
    private(set) var relationships: [Friendship]?
    private(set) var lastRelationshipError: Error?
    private(set) var lastProblem: Error?
    private(set) var saving = false

    var relationshipProblem: String? {
        lastRelationshipError.map { localizedErrorText($0, locale: LocaleStore.shared.effectiveLocale) }
    }

    var problem: String? {
        lastProblem.map { localizedErrorText($0, locale: LocaleStore.shared.effectiveLocale) }
    }
    private(set) var selfHasPhoto = false
    private var avatarRevision = 0
    @ObservationIgnored private var loadRevision = 0

    init(session: SessionStore) { self.session = session }

    private struct PlayerList: Decodable { let players: [Player] }

    func load() async {
        struct FriendList: Decodable { let relationships: [Friendship] }
        loadRevision += 1
        let requested = loadRevision
        let scope = session.scope
        do {
            let result: FriendList = try await session.authorized {
                try await session.api.get("/api/me/friendships", token: $0)
            }
            guard !Task.isCancelled, requested == loadRevision, session.scope == scope else { return }
            relationships = result.relationships
            lastRelationshipError = nil
        } catch is CancellationError { return }
        catch {
            guard !Task.isCancelled, requested == loadRevision, session.scope == scope else { return }
            relationships = nil
            lastRelationshipError = error
        }
        avatarRevision += 1
    }

    func search(_ query: String) async throws -> [Player] {
        let result: PlayerList = try await session.authorized {
            try await session.api.post("/api/players/search", body: ["query": query], token: $0)
        }
        return result.players
    }

    func rosterSuggestions() async throws -> [Player] {
        let result: PlayerList = try await session.authorized {
            try await session.api.get("/api/competitions/roster-suggestions", token: $0)
        }
        return result.players
    }

    func connect(_ player: Player, accept: Bool) async {
        await write {
            let endpoint = accept ? "accept" : "request"
            let _: Friendship = try await session.authorized {
                try await session.api.post("/api/me/friendships/\(player.id)/\(endpoint)", body: [String: String](), token: $0)
            }
            await load()
        }
    }

    func rename(_ name: String) async {
        await write {
            let updated: PlayerResponse = try await session.authorized {
                try await session.api.post("/api/me/profile", body: ["displayName": name], token: $0)
            }
            try session.updatePlayer(updated.player)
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
            try session.updatePlayer(updated.player)
            avatarRevision += 1
        }
    }

    func avatarRequest(for player: Player) -> AvatarRequest? {
        guard let viewer = session.scope, !player.isGuest,
              session.player?.id == player.id || relationships?.contains(where: {
                  $0.playerId == player.id && $0.status == .friends
              }) == true else { return nil }
        return AvatarRequest(viewer: viewer, playerId: player.id, revision: avatarRevision)
    }

    func avatarImage(_ request: AvatarRequest) async -> UIImage? {
        guard session.scope == request.viewer, avatarRevision == request.revision,
              UUID(uuidString: request.playerId) != nil else { return nil }
        let data = try? await session.authorized { token in
            try await session.api.data(
                session.api.url("/api/players/\(request.playerId)/avatar"), token: token, accept: "image/webp"
            )
        }
        guard !Task.isCancelled, session.scope == request.viewer, avatarRevision == request.revision else { return nil }
        let image = data.flatMap { UIImage(data: $0) }
        if request.playerId == session.player?.id { selfHasPhoto = image != nil }
        return image
    }

    private struct PlayerResponse: Decodable { let player: Player }

    private func write(_ action: () async throws -> Void) async {
        guard !saving else { return }
        saving = true
        lastProblem = nil
        defer { saving = false }
        do { try await action() }
        catch is CancellationError { }
        catch { lastProblem = error }
    }
}
