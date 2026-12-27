import Foundation
import Testing
import UchivaCore

private let game = GameReference(
    competitionId: "10000000-0000-0000-0000-000000000001",
    gameId: "10000000-0000-0000-0000-000000000002"
)
private let account = WatchAccount(scope: UUID(), playerId: "maya")
private let ids = (1...3).map { "20000000-0000-0000-0000-\(String(format: "%012d", $0))" }

private func point(_ id: String, player: String = "maya") -> QueuedWatchAction {
    QueuedWatchAction(game: game, command: .init(action: .point, target: player, id: id))
}

private func snapshot(
    _ first: Int, _ second: Int, confirmed: [String] = [], version: Int = 8,
    mode: ScoringMode? = nil, modeVersion: Int? = nil
) throws -> WatchSnapshot {
    var json: [String: Any] = [
        "game": ["accountId": account.playerId, "competitionId": game.competitionId, "gameId": game.gameId],
        "revision": 7,
        "competitionOpen": true,
        "target": 11,
        "players": [["id": "maya", "name": "Maya", "score": first], ["id": "eli", "name": "Eli", "score": second]],
        "organizerId": "maya",
        "canScore": true,
        "canTakeOver": false,
        "recentActionIds": confirmed,
        "historyVersion": version,
        "canFinish": false,
        "canRematch": false,
        "firstServerId": "eli",
    ]
    json["scoringMode"] = mode?.rawValue
    json["modeVersion"] = modeVersion
    return try JSONDecoder().decode(WatchSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
}

@Test func onlyTheConfirmedWinnerGetsTheCelebration() throws {
    let source = try snapshot(11, 6)
    var json = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(source)) as? [String: Any])
    func decode() throws -> WatchSnapshot {
        try JSONDecoder().decode(WatchSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    }
    #expect(!(try decode()).confirmedWearerWin)
    json["result"] = "Maya wins"
    json["winnerId"] = "maya"
    #expect(try decode().confirmedWearerWin)
    json["winnerId"] = "eli"
    #expect(!(try decode()).confirmedWearerWin)
    json.removeValue(forKey: "winnerId")
    #expect(try decode().confirmedWearerWin)
    json["result"] = "Game abandoned"
    #expect(!(try decode()).confirmedWearerWin)
}

@Test func twoWatchKeepsOneClaimAndProjectsItOnlyAgainstItsOriginalScore() throws {
    var queue = WatchOutbox(account: account, selected: game)
    let first = QueuedWatchAction(game: game, command: .init(
        action: .point, target: ids[1], version: 8, id: ids[0], modeVersion: 1
    ))
    let second = QueuedWatchAction(game: game, command: .init(
        action: .point, target: ids[1], version: 8, id: ids[2], modeVersion: 1
    ))
    #expect(first.command.valid)
    let appendedFirst = queue.append(first)
    let appendedSecond = queue.append(second)
    #expect(appendedFirst)
    #expect(!appendedSecond)
    let restored = try JSONDecoder().decode(WatchOutbox.self, from: JSONEncoder().encode(queue))
    #expect(restored.points == [first])

    var projected = WatchOutbox(account: account, selected: game)
    let own = QueuedWatchAction(game: game, command: .init(
        action: .point, target: "maya", version: 8, id: ids[0], modeVersion: 1
    ))
    let appendedOwn = projected.append(own)
    #expect(appendedOwn)
    #expect(try projected.projected(snapshot(4, 3, mode: .twoWatch, modeVersion: 1)).map(\.score) == [5, 3])
    #expect(try projected.projected(snapshot(4, 4, version: 9, mode: .twoWatch, modeVersion: 1)).map(\.score) == [4, 4])
    #expect(try projected.projected(snapshot(4, 3, mode: .single, modeVersion: 2)).map(\.score) == [4, 3])
    let canceled = projected.removeUnsent(own)
    #expect(canceled)
}

@Test func queuePreservesOrderAndActionIdentityAcrossRestart() throws {
    var queue = WatchOutbox(account: account, selected: game)
    queue.append(point(ids[0]))
    queue.append(point(ids[1], player: "eli"))
    #expect(queue.markFirstAttempted()?.command.id == ids[0])
    let data = try JSONEncoder().encode(queue)
    var restored = try JSONDecoder().decode(WatchOutbox.self, from: data)
    #expect(restored.points.map(\.command.id) == [ids[0], ids[1]])
    #expect(restored.points.first?.attempted == true)
    let removedAttempted = restored.removeUnsent(point(ids[0]))
    let replayed = restored.markFirstAttempted()
    #expect(!removedAttempted)
    #expect(replayed?.command.id == ids[0])

    let saved = try snapshot(5, 4, confirmed: [ids[0]])
    #expect(restored.projected(saved).map(\.score) == [5, 5])
    restored.confirm(game: game, ids: [ids[0]])
    #expect(restored.points.map(\.command.id) == [ids[1]])
    #expect(restored.projected(saved).map(\.score) == [5, 5])
    let removedUnsent = restored.removeUnsent(point(ids[1], player: "eli"))
    #expect(removedUnsent)
    #expect(restored.projected(saved).map(\.score) == [5, 4])
}

@Test func queueEnforcesLimitAndClearsOtherSessions() {
    var queue = WatchOutbox(account: account, selected: game)
    for _ in 0..<40 {
        let appended = queue.append(point(UUID().uuidString))
        #expect(appended)
    }
    let overLimit = queue.append(point(ids[0]))
    #expect(!overLimit)
    queue.management = .init(game: game, command: .init(action: .rematch, version: 8))
    queue.deferredUndo = point(ids[1])
    queue.scope(to: WatchAccount(scope: UUID(), playerId: account.playerId))
    #expect(queue.points.isEmpty)
    #expect(queue.selected == nil)
    #expect(queue.management == nil)
    #expect(queue.deferredUndo == nil)
}

@Test func projectionStopsAtTheFirstWinningPoint() throws {
    var queue = WatchOutbox(account: account, selected: game)
    queue.append(point(ids[0]))
    queue.append(point(ids[1]))
    queue.append(point(ids[2], player: "eli"))
    let saved = try snapshot(10, 9)
    #expect(queue.projected(saved).map(\.score) == [11, 9])
}

@Test func gestureDistinguishesAReleasedHoldFromScoringAndPageNavigation() {
    let down = WatchTouch(time: 1, x: 110, y: 120)
    func release(_ dt: Double, _ x: Double, _ y: Double, contacts: Int = 1, ended: Bool = true) -> WatchGesture? {
        .classify([down, .init(time: 1 + dt, x: x, y: y)], width: 140, contacts: contacts, released: ended)
    }
    #expect(release(0.10, 111, 121) == .wearerPoint)
    #expect(release(0.77, 111, 121) == .hold)
    #expect(release(0.18, 30, 122) == .opponentPoint)
    #expect(release(0.22, 111, 55) == .management)
    #expect(release(0.18, 139, 120) == nil)
    #expect(release(0.18, 48, 57) == nil)
    #expect(release(0.11, 111, 121, contacts: 2) == nil)
    #expect(release(0.77, 111, 121, ended: false) == nil)
}

@Test func operatorGestureClassifiesTopAndBottomCardsAndDisablesHorizontalSwipe() {
    #expect(WatchGesture.classifyOperator(
        [WatchTouch(time: 0, x: 90, y: 40), WatchTouch(time: 0.1, x: 90, y: 40)],
        cardAreaHeight: 160, contacts: 1, released: true
    ) == .topCardPoint)
    #expect(WatchGesture.classifyOperator(
        [WatchTouch(time: 0, x: 90, y: 120), WatchTouch(time: 0.1, x: 90, y: 120)],
        cardAreaHeight: 160, contacts: 1, released: true
    ) == .bottomCardPoint)
    #expect(WatchGesture.classifyOperator(
        [WatchTouch(time: 0, x: 90, y: 80), WatchTouch(time: 0.1, x: 90, y: 80)],
        cardAreaHeight: 160, contacts: 1, released: true
    ) == nil)
    #expect(WatchGesture.classifyOperator(
        [WatchTouch(time: 0, x: 140, y: 40), WatchTouch(time: 0.2, x: 40, y: 40)],
        cardAreaHeight: 160, contacts: 1, released: true
    ) == nil)
    #expect(WatchGesture.classifyOperator(
        [WatchTouch(time: 0, x: 90, y: 80), WatchTouch(time: 0.7, x: 90, y: 80)],
        cardAreaHeight: 160, contacts: 1, released: true
    ) == .hold)
}

@Test func operatorSnapshotNeverTriggersWearerVictoryCelebration() throws {
    let json: [String: Any] = [
        "game": ["accountId": "operator-1", "competitionId": game.competitionId, "gameId": game.gameId],
        "revision": 9,
        "competitionOpen": true,
        "target": 11,
        "viewerRole": "operator",
        "players": [
            ["id": "p1", "name": "Alex", "score": 11, "isGuest": false],
            ["id": "g1", "name": "Jordan", "score": 7, "isGuest": true],
        ],
        "result": "Alex wins",
        "winnerId": "p1",
        "organizerId": "operator-1",
        "organizerName": "Maya",
        "canScore": false,
        "canTakeOver": false,
        "recentActionIds": [],
        "historyVersion": 18,
        "canFinish": true,
        "canRematch": true,
        "firstServerId": "p1",
    ]
    let decoded = try JSONDecoder().decode(WatchSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    #expect(decoded.isOperator)
    #expect(!decoded.confirmedWearerWin)
    #expect(decoded.players[1].isGuest == true)
}

@Test func courtsideSnapshotAndPlayingOperatorDecodeCleanly() throws {
    let operatorPlayer = Player(id: "op-1", displayName: "Maya", role: .operatorRole)
    #expect(operatorPlayer.isCompetitor)
    #expect(operatorPlayer.isOperator)
    #expect(WatchRequest.scoringProtocolVersion == 5)

    let json: [String: Any] = [
        "game": ["accountId": "op-1", "competitionId": game.competitionId, "gameId": game.gameId],
        "revision": 3,
        "competitionOpen": true,
        "target": 11,
        "viewerRole": "operator",
        "scoringMode": "courtside",
        "modeVersion": 1,
        "players": [
            ["id": "g1", "name": "Charlie", "score": 4, "isGuest": true],
            ["id": "g2", "name": "Dave", "score": 2, "isGuest": true],
        ],
        "organizerId": "op-1",
        "organizerName": "Maya",
        "canScore": false,
        "canTakeOver": false,
        "recentActionIds": [],
        "historyVersion": 6,
        "canFinish": false,
        "canRematch": false,
        "firstServerId": "g1",
    ]
    let decoded = try JSONDecoder().decode(WatchSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    #expect(decoded.isCourtside)
    #expect(decoded.scoringMode == .courtside)
    #expect(!decoded.canScore)
}

@Test func watchHintSupportsEmbeddedSnapshotAndCreateGameValidation() throws {
    let snap = try snapshot(6, 5, mode: .twoWatch, modeVersion: 1)
    let hint = WatchHint(account: account, game: game, revision: 7, snapshot: snap)
    let decodedHint = try JSONDecoder().decode(WatchHint.self, from: JSONEncoder().encode(hint))
    #expect(decodedHint.snapshot?.revision == 7)
    #expect(decodedHint.snapshot?.players.map(\.score) == [6, 5])

    // Legacy hint JSON without snapshot still decodes cleanly.
    let legacyData = Data(#"{"version":1,"revision":3}"#.utf8)
    let legacyHint = try JSONDecoder().decode(WatchHint.self, from: legacyData)
    #expect(legacyHint.snapshot == nil)
    #expect(legacyHint.revision == 3)

    let validCreate = WatchCreateGameRequest(
        actionId: ids[0],
        competitionId: game.competitionId,
        opponentId: ids[1],
        target: 11,
        scoringMode: .twoWatch
    )
    #expect(validCreate.valid)

    let invalidTarget = WatchCreateGameRequest(
        actionId: ids[0],
        competitionId: game.competitionId,
        opponentId: ids[1],
        target: 15,
        scoringMode: .single
    )
    #expect(!invalidTarget.valid)

    let invalidMode = WatchCreateGameRequest(
        actionId: ids[0],
        competitionId: game.competitionId,
        opponentId: ids[1],
        target: 21,
        scoringMode: .courtside
    )
    #expect(!invalidMode.valid)

    var outbox = WatchOutbox(account: account)
    outbox.pendingCreateGame = validCreate
    let restoredOutbox = try JSONDecoder().decode(WatchOutbox.self, from: JSONEncoder().encode(outbox))
    #expect(restoredOutbox.pendingCreateGame == validCreate)
    outbox.scope(to: WatchAccount(scope: UUID(), playerId: account.playerId))
    #expect(outbox.pendingCreateGame == nil)
}
