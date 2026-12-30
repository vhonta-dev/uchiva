import Foundation
import UchivaCore
import XCTest
@testable import Uchiva

@MainActor
final class ProfileStatsTests: XCTestCase {
    func testProfileStatsStoreDecodesSummaryHandlesEmptyAndClearsOnSignOut() async throws {
        let maya = Player(id: "00000000-0000-4000-8000-000000000001", displayName: "Maya")
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "access", expiresAt: 4102444800), refresh: "refresh", player: maya
        ))
        let session = makeSession(credentials)
        let store = ProfileStatsStore(session: session)

        _ = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(maya.id)","displayName":"Maya"}}"#),
            .init(
                path: "/api/stats/summary",
                token: "access",
                reply: #"{"wins":14,"losses":6,"totalGames":20,"winRate":0.7,"currentStreak":{"outcome":"win","count":3},"recentForm":["W","W","L","W","W"]}"#
            ),
            .init(
                path: "/api/stats/summary",
                token: "access",
                reply: #"{"wins":0,"losses":0,"totalGames":0,"winRate":null,"currentStreak":null,"recentForm":[]}"#
            ),
            .init(path: "/api/session/logout", token: "refresh", reply: "", status: 204),
        ]) {
            await session.restore()
            await store.load()
            XCTAssertEqual(
                store.summary,
                ProfileStatsSummary(
                    wins: 14,
                    losses: 6,
                    totalGames: 20,
                    winRate: 0.7,
                    currentStreak: .init(outcome: "win", count: 3),
                    recentForm: ["W", "W", "L", "W", "W"]
                )
            )
            XCTAssertNil(store.lastError)

            await store.load()
            XCTAssertEqual(
                store.summary,
                ProfileStatsSummary(
                    wins: 0,
                    losses: 0,
                    totalGames: 0,
                    winRate: nil,
                    currentStreak: nil,
                    recentForm: []
                )
            )

            await session.signOut()
            await store.load()
            XCTAssertNil(store.summary)
        }
    }
}
