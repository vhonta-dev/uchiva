import Foundation
import UchivaCore
import XCTest
@testable import Uchiva

@MainActor
final class PhoneWatchBridgeTests: XCTestCase {
    func testAuthorizedPointUsesTheSameIDAcrossRetriesAndRejectsAnotherScope() async throws {
        let maya = "00000000-0000-0000-0000-000000000101"
        let alex = "00000000-0000-0000-0000-000000000102"
        let game = GameReference(
            competitionId: "00000000-0000-0000-0000-000000000103",
            gameId: "00000000-0000-0000-0000-000000000104"
        )
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "access", expiresAt: 4_102_444_800), refresh: "refresh",
            player: .init(id: maya, displayName: "Maya")
        ))
        let scope = try XCTUnwrap(credentials.value?.scope)
        let account = WatchAccount(scope: scope, playerId: maya)
        let session = makeSession(credentials)
        let bridge = PhoneWatchBridge(session: session, activateConnectivity: false)
        let point = WatchCommand(action: .point, target: maya, version: 1, modeVersion: 1)
        let allowed = try JSONEncoder().encode(WatchRequest(operation: .command, account: account, game: game, command: point))
        let staleAccount = WatchAccount(scope: UUID(), playerId: maya)
        let denied = try JSONEncoder().encode(WatchRequest(operation: .command, account: staleAccount, game: game, command: point))
        let gameBody = """
        {"id":"\(game.gameId)","creatorId":"\(maya)","target":11,"status":"in_progress","tied":false,
        "createdAt":"2026-12-17T10:00:00Z","players":[{"id":"\(maya)","score":1},{"id":"\(alex)","score":0}]}
        """
        let scoreboard = """
        {"game":{"accountId":"\(maya)","competitionId":"\(game.competitionId)","gameId":"\(game.gameId)"},
        "revision":1,"competitionOpen":true,"target":11,"players":[{"id":"\(maya)","name":"Maya","score":1},
        {"id":"\(alex)","name":"Alex","score":0}],"organizerId":"\(maya)","canScore":true,"canTakeOver":false,
        "recentActionIds":["\(point.id)"],"historyVersion":1,"canFinish":false,"canRematch":false,"scoringMode":"two-watch","modeVersion":1}
        """
        let snapshotRequest = try JSONEncoder().encode(WatchRequest(operation: .snapshot, account: account, game: game))
        var oldRequest = try XCTUnwrap(try JSONSerialization.jsonObject(with: snapshotRequest) as? [String: Any])
        oldRequest.removeValue(forKey: "scoringProtocol")
        let oldPayload = try JSONSerialization.data(withJSONObject: oldRequest)
        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(maya)","displayName":"Maya"}}"#),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
            .init(path: game.path + "/points", token: "access", reply: gameBody),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
            .init(path: game.path + "/points", token: "access", reply: gameBody),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
            .init(path: "/api/session/logout", token: "refresh", reply: ""),
        ]) {
            let mismatch = await bridge.receive(denied)
            XCTAssertEqual(mismatch.status, .differentAccount)
            XCTAssertEqual(mismatch.account, account)
            let oldWatch = await bridge.receive(oldPayload)
            XCTAssertEqual(oldWatch.status, .rejected)
            XCTAssertNil(oldWatch.snapshot)
            for _ in 0..<2 {
                let saved = await bridge.receive(allowed)
                XCTAssertEqual(saved.status, .saved)
                XCTAssertEqual(saved.actionId, point.id)
                XCTAssertEqual(saved.snapshot?.players.map(\.score), [1, 0])
                XCTAssertEqual(saved.snapshot?.scoringMode, .twoWatch)
            }
            await session.signOut()
            let signedOut = await bridge.receive(allowed)
            XCTAssertEqual(signedOut.status, .signedOut)
        }
        let attempts = try XCTUnwrap(recorded)
        XCTAssertEqual(attempts.count, 3)
        for attempted in attempts.prefix(2) {
            let body = try XCTUnwrap(try JSONSerialization.jsonObject(with: attempted) as? [String: Any])
            XCTAssertEqual(body["playerId"] as? String, maya)
            XCTAssertEqual(body["actionId"] as? String, point.id)
            XCTAssertEqual(body["expectedSequence"] as? Int, 1)
            XCTAssertEqual(body["modeVersion"] as? Int, 1)
        }
    }

    func testActiveGameDiscoveryDoesNotDependOnInvitationsOrLocalCreation() async throws {
        let maya = "00000000-0000-0000-0000-000000000101"
        let game = GameReference(
            competitionId: "00000000-0000-0000-0000-000000000103",
            gameId: "00000000-0000-0000-0000-000000000104"
        )
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "access", expiresAt: 4_102_444_800), refresh: "refresh",
            player: .init(id: maya, displayName: "Maya")
        ))
        let bridge = PhoneWatchBridge(session: makeSession(credentials), activateConnectivity: false)
        let request = try JSONEncoder().encode(WatchRequest(operation: .offers))
        let active = """
        {"games":[{"gameId":"\(game.gameId)","competitionId":"\(game.competitionId)",
        "competitionName":"Friday match","opponentName":"Alex","ownScore":8,"opponentScore":6}]}
        """
        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(maya)","displayName":"Maya"}}"#),
            .init(path: "/api/competitions/active-games", token: "access", reply: active),
            .init(path: "/api/game-invitations", token: "access", reply: #"{"invitations":[]}"#),
            .init(path: "/api/competitions/active-games", token: "access", reply: #"{"games":[]}"#),
            .init(path: "/api/game-invitations", token: "access", reply: #"{"invitations":[]}"#),
        ]) {
            let first = await bridge.receive(request)
            XCTAssertEqual(first.status, .ok)
            XCTAssertEqual(first.offers?.activeGames?.first?.game, game)
            XCTAssertEqual(first.offers?.activeGames?.first?.ownScore, 8)
            XCTAssertEqual(first.offers?.invitations.count, 0)
            let later = await bridge.receive(request)
            XCTAssertEqual(later.status, .ok)
            XCTAssertEqual(later.offers?.activeGames?.count, 0)
            XCTAssertNil(later.offers?.created)
        }
        XCTAssertNotNil(recorded)
    }

    func testIncompatibleRequestIsRejectedWithoutReadingCredentials() async {
        let bridge = PhoneWatchBridge(session: makeSession(MemoryCredentials(nil)), activateConnectivity: false)
        let reply = await bridge.receive(Data(#"{"version":99,"operation":"offers"}"#.utf8))
        XCTAssertEqual(reply.status, .incompatible)
    }
}
