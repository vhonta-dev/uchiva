import Foundation
import UchivaCore
import XCTest
@testable import Uchiva

@MainActor
final class LiveActivityManagerTests: XCTestCase {
    func testAutoModeSuppressesWatchActiveGameAndExpiresCleanly() {
        let suiteName = "LiveActivityManagerTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let manager = LiveActivityManager(defaults: defaults)
        let gameA = GameReference(competitionId: UUID().uuidString, gameId: UUID().uuidString)
        let gameB = GameReference(competitionId: UUID().uuidString, gameId: UUID().uuidString)
        let start = Date(timeIntervalSince1970: 1_700_000_000)

        XCTAssertEqual(manager.mode, .auto)
        XCTAssertFalse(manager.isSuppressed(gameA, now: start))

        manager.markWatchActive(for: gameA, at: start)
        XCTAssertTrue(manager.isSuppressed(gameA, now: start.addingTimeInterval(60)))
        XCTAssertFalse(manager.isSuppressed(gameB, now: start.addingTimeInterval(60)))

        // TTL expires safely if the watch disconnects without returning to offers.
        XCTAssertFalse(manager.isSuppressed(gameA, now: start.addingTimeInterval(LiveActivityManager.suppressionTTL + 1)))

        // Clearing watch active releases suppression immediately.
        manager.markWatchActive(for: gameA, at: start)
        manager.clearWatchActive(for: gameA)
        XCTAssertFalse(manager.isSuppressed(gameA, now: start.addingTimeInterval(10)))
    }

    func testAlwaysAndOffModesOverrideWatchSuppressionAndPersist() {
        let suiteName = "LiveActivityManagerTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let game = GameReference(competitionId: UUID().uuidString, gameId: UUID().uuidString)
        let manager = LiveActivityManager(defaults: defaults)
        manager.markWatchActive(for: game)

        manager.setMode(.always)
        XCTAssertFalse(manager.isSuppressed(game))

        manager.setMode(.off)
        XCTAssertTrue(manager.isSuppressed(game))

        let reloaded = LiveActivityManager(defaults: defaults)
        XCTAssertEqual(reloaded.mode, .off)
        XCTAssertTrue(reloaded.isSuppressed(game))
    }
}
