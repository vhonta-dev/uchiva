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
        let point = WatchCommand(action: .point, target: maya)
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
        "recentActionIds":["\(point.id)"],"historyVersion":1,"canFinish":false,"canRematch":false}
        """
        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(maya)","displayName":"Maya"}}"#),
            .init(path: game.path + "/points", token: "access", reply: gameBody),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
            .init(path: game.path + "/points", token: "access", reply: gameBody),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
            .init(path: "/api/session/logout", token: "refresh", reply: ""),
        ]) {
            let mismatch = await bridge.receive(denied)
            XCTAssertEqual(mismatch.status, .differentAccount)
            XCTAssertEqual(mismatch.account, account)
            for _ in 0..<2 {
                let saved = await bridge.receive(allowed)
                XCTAssertEqual(saved.status, .saved)
                XCTAssertEqual(saved.actionId, point.id)
                XCTAssertEqual(saved.snapshot?.players.map(\.score), [1, 0])
            }
            await session.signOut()
            let signedOut = await bridge.receive(allowed)
            XCTAssertEqual(signedOut.status, .signedOut)
        }
        let attempts = try XCTUnwrap(recorded)
        XCTAssertEqual(attempts.count, 3)
        for attempted in attempts.prefix(2) {
            let body = try JSONDecoder().decode([String: String].self, from: attempted)
            XCTAssertEqual(body, ["playerId": maya, "actionId": point.id])
        }
    }

    func testIncompatibleRequestIsRejectedWithoutReadingCredentials() async {
        let bridge = PhoneWatchBridge(session: makeSession(MemoryCredentials(nil)), activateConnectivity: false)
        let reply = await bridge.receive(Data(#"{"version":99,"operation":"offers"}"#.utf8))
        XCTAssertEqual(reply.status, .incompatible)
    }
}
