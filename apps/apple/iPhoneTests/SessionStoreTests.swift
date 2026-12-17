import Foundation
import UchivaCore
import XCTest
@testable import Uchiva

@MainActor
final class SessionStoreTests: XCTestCase {
    func testRenewalReusesOperationIDAfterLostResponse() async throws {
        let player = Player(id: "maya", displayName: "Maya")
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "expired", expiresAt: 0), refresh: "first", player: player
        ))
        let session = makeSession(credentials)
        let recorded = await Exercise.run([
            .init(path: "/api/session/refresh", token: "first", reply: nil),
            .init(
                path: "/api/session/refresh", token: "first",
                reply: #"{"access":{"token":"access","expiresAt":4102444800},"refresh":"second"}"#
            ),
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"maya","displayName":"Maya"}}"#),
        ]) {
            await session.restore()
            XCTAssertNotNil(credentials.value?.operationId)
            await session.restore()
        }
        let attempts = try XCTUnwrap(recorded)
        XCTAssertEqual(attempts.count, 2)
        guard attempts.count == 2 else { return }
        XCTAssertEqual(attempts[0], attempts[1])
        XCTAssertEqual(credentials.value?.refresh, "second")
        XCTAssertNil(credentials.value?.operationId)
        XCTAssertEqual(session.player, player)
    }
}
