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
            .init(path: game.path + "/points", query: "view=scoreboard", token: "access", reply: scoreboard),
            .init(path: game.path + "/points", query: "view=scoreboard", token: "access", reply: scoreboard),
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
            .init(path: "/api/competitions/watch-setup", token: "access", reply: #"{"competitions":[]}"#),
            .init(path: "/api/competitions/active-games", token: "access", reply: #"{"games":[]}"#),
            .init(path: "/api/game-invitations", token: "access", reply: #"{"invitations":[]}"#),
            .init(path: "/api/competitions/watch-setup", token: "access", reply: #"{"competitions":[]}"#),
        ], ordered: false) {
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

    func testUnavailableGameClearsTheRememberedWatchOffer() async throws {
        let player = "00000000-0000-0000-0000-000000000101"
        let game = GameReference(competitionId: UUID().uuidString, gameId: UUID().uuidString)
        let scope = UUID()
        let credentials = MemoryCredentials(StoredSession(
            scope: scope, access: .init(token: "access", expiresAt: 4_102_444_800), refresh: "refresh",
            player: .init(id: player, displayName: "Maya")
        ))
        let session = makeSession(credentials)
        let bridge = PhoneWatchBridge(session: session, activateConnectivity: false)
        let account = WatchAccount(scope: scope, playerId: player)
        let read = try JSONEncoder().encode(WatchRequest(operation: .snapshot, account: account, game: game))
        let offers = try JSONEncoder().encode(WatchRequest(operation: .offers))

        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(player)","displayName":"Maya"}}"#),
            .init(path: game.path + "/scoreboard", token: "access", reply: #"{"code":"COMPETITION_GAME_NOT_FOUND","message":"The game does not exist in this competition."}"#, status: 404),
            .init(path: "/api/competitions/active-games", token: "access", reply: "{}", status: 404),
            .init(path: "/api/game-invitations", token: "access", reply: #"{"invitations":[]}"#),
            .init(path: "/api/competitions/watch-setup", token: "access", reply: "{}", status: 404),
        ], ordered: false) {
            await session.restore()
            bridge.rememberCreated(game)
            let missing = await bridge.receive(read)
            XCTAssertEqual(missing.status, .missing)
            XCTAssertNil(missing.snapshot)
            let refreshed = await bridge.receive(offers)
            XCTAssertEqual(refreshed.status, .ok)
            XCTAssertNil(refreshed.offers?.created)
        }
        XCTAssertNotNil(recorded)
    }

    func testCourtsideSnapshotRejectsPreV4WatchesAndAllowsV4ReadOnly() async throws {
        let maya = "00000000-0000-0000-0000-000000000101"
        let charlie = "00000000-0000-0000-0000-000000000105"
        let dave = "00000000-0000-0000-0000-000000000106"
        let game = GameReference(
            competitionId: "00000000-0000-0000-0000-000000000103",
            gameId: "00000000-0000-0000-0000-000000000107"
        )
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "access", expiresAt: 4_102_444_800), refresh: "refresh",
            player: .init(id: maya, displayName: "Maya")
        ))
        let scope = try XCTUnwrap(credentials.value?.scope)
        let account = WatchAccount(scope: scope, playerId: maya)
        let bridge = PhoneWatchBridge(session: makeSession(credentials), activateConnectivity: false)
        let scoreboard = """
        {"game":{"accountId":"\(maya)","competitionId":"\(game.competitionId)","gameId":"\(game.gameId)"},
        "revision":2,"competitionOpen":true,"target":11,"viewerRole":"operator",
        "players":[{"id":"\(charlie)","name":"Charlie","score":3,"isGuest":true},
        {"id":"\(dave)","name":"Dave","score":1,"isGuest":true}],
        "organizerId":"\(maya)","organizerName":"Maya","canScore":false,"canTakeOver":false,
        "recentActionIds":[],"historyVersion":4,"canFinish":false,"canRematch":false,
        "scoringMode":"courtside","modeVersion":1}
        """
        let v4Payload = try JSONEncoder().encode(WatchRequest(operation: .snapshot, account: account, game: game))
        var v3Object = try XCTUnwrap(try JSONSerialization.jsonObject(with: v4Payload) as? [String: Any])
        v3Object["scoringProtocol"] = 3
        let v3Payload = try JSONSerialization.data(withJSONObject: v3Object)

        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(maya)","displayName":"Maya"}}"#),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
            .init(path: game.path + "/scoreboard", token: "access", reply: scoreboard),
        ]) {
            let v3Reply = await bridge.receive(v3Payload)
            XCTAssertEqual(v3Reply.status, .rejected)
            XCTAssertNil(v3Reply.snapshot)
            XCTAssertEqual(v3Reply.message, "This game is scored on a courtside device.")

            let v4Reply = await bridge.receive(v4Payload)
            XCTAssertEqual(v4Reply.status, .ok)
            XCTAssertEqual(v4Reply.snapshot?.scoringMode, .courtside)
            XCTAssertEqual(v4Reply.snapshot?.canScore, false)
        }
        XCTAssertNotNil(recorded)
    }

    func testWatchSetupAndCreateGameReturnScoreboardAndSuppressLiveActivity() async throws {
        let nazar = "00000000-0000-0000-0000-000000000101"
        let liam = "00000000-0000-0000-0000-000000000102"
        let competitionId = "00000000-0000-0000-0000-000000000103"
        let createdGameId = "00000000-0000-0000-0000-000000000108"
        let actionId = "00000000-0000-0000-0000-000000000109"
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "access", expiresAt: 4_102_444_800), refresh: "refresh",
            player: .init(id: nazar, displayName: "Nazar")
        ))
        let scope = try XCTUnwrap(credentials.value?.scope)
        let account = WatchAccount(scope: scope, playerId: nazar)
        let bridge = PhoneWatchBridge(session: makeSession(credentials), activateConnectivity: false)

        let setupJSON = """
        {"competitions":[{"competitionId":"\(competitionId)","competitionName":"Saturday Party","defaultTarget":11,
        "opponents":[{"id":"\(liam)","name":"Liam","role":"player","wins":2,"inActiveGame":false,"twoWatchEligible":true}]}]}
        """
        let createdSnapshotJSON = """
        {"game":{"accountId":"\(nazar)","competitionId":"\(competitionId)","gameId":"\(createdGameId)"},
        "revision":4,"competitionOpen":true,"target":11,
        "players":[{"id":"\(nazar)","name":"Nazar","score":0},{"id":"\(liam)","name":"Liam","score":0}],
        "organizerId":"\(nazar)","canScore":true,"canTakeOver":false,"recentActionIds":[],
        "historyVersion":1,"canFinish":false,"canRematch":false,"scoringMode":"two-watch","modeVersion":1}
        """
        let setupReq = try JSONEncoder().encode(WatchRequest(operation: .watchSetup, account: account))
        let createReq = try JSONEncoder().encode(WatchRequest(
            operation: .createGame,
            account: account,
            createGame: .init(actionId: actionId, competitionId: competitionId, opponentId: liam, target: 11, scoringMode: .twoWatch)
        ))

        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(nazar)","displayName":"Nazar"}}"#),
            .init(path: "/api/competitions/watch-setup", token: "access", reply: setupJSON),
            .init(path: "/api/competitions/\(competitionId)/games", query: "view=scoreboard", token: "access", reply: createdSnapshotJSON),
        ]) {
            let setupReply = await bridge.receive(setupReq)
            XCTAssertEqual(setupReply.status, .ok)
            XCTAssertEqual(setupReply.competitions?.first?.competitionName, "Saturday Party")
            XCTAssertEqual(setupReply.competitions?.first?.opponents.first?.twoWatchEligible, true)
            XCTAssertEqual(setupReply.competitions?.first?.opponents.first?.name, "Liam")

            let createdReply = await bridge.receive(createReq)
            XCTAssertEqual(createdReply.status, .saved)
            XCTAssertEqual(createdReply.actionId, actionId)
            XCTAssertEqual(createdReply.snapshot?.game.gameId, createdGameId)
            XCTAssertEqual(createdReply.snapshot?.scoringMode, .twoWatch)
            XCTAssertEqual(createdReply.snapshot?.players.map(\.name), ["Nazar", "Liam"])
            XCTAssertEqual(createdReply.snapshot?.players.map(\.score), [0, 0])
            if let wire = try? JSONEncoder().encode(createdReply) {
                let payload = String(decoding: wire, as: UTF8.self)
                XCTAssertFalse(payload.contains("email"))
                XCTAssertFalse(payload.contains("avatar"))
            } else {
                XCTFail("Could not encode the watch reply")
            }
            XCTAssertTrue(LiveActivityManager.shared.isSuppressed(GameReference(competitionId: competitionId, gameId: createdGameId)))
        }
        XCTAssertNotNil(recorded)
        LiveActivityManager.shared.clearWatchActive(for: nil)
    }
}
