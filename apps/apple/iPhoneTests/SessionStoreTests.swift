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

    func testFirebaseGrantRequiresApprovalBeforeStoringSession() async throws {
        let credentials = MemoryCredentials(nil)
        let session = makeSession(credentials, firebase: FixtureFirebase(proof: "firebase-proof"))
        let attempts = await Exercise.run([
            .init(path: "/api/session/bootstrap", token: "firebase-proof", reply: #"{"kind":"registration","email":"player@example.test","registrationToken":"registration-grant","expiresAt":4102444800}"#),
            .init(path: "/api/session/registration", token: "registration-grant", reply: #"{"kind":"approval","approvalStatus":"pending","player":{"id":"maya","displayName":"Maya","email":"player@example.test"},"registrationToken":"registration-grant","expiresAt":4102444800}"#),
            .init(path: "/api/session/registration", token: "registration-grant", reply: #"{"kind":"session","player":{"id":"maya","displayName":"Maya","email":"player@example.test"},"access":{"token":"new-access","expiresAt":4102444800},"refresh":"new-refresh"}"#),
        ]) {
            await session.signIn(.google)
            XCTAssertEqual(session.registration?.email, "player@example.test")
            XCTAssertNil(session.player)
            await session.register("Maya")
            XCTAssertEqual(session.registration?.approval, .pending)
            XCTAssertNil(credentials.value)
            XCTAssertNil(session.scope)
            await session.register(nil)
        }
        XCTAssertNotNil(attempts)
        XCTAssertEqual(credentials.value?.refresh, "new-refresh")
        XCTAssertEqual(session.player?.id, "maya")
        XCTAssertNil(session.registration)
        XCTAssertNotNil(session.scope)
    }

    func testCanceledProviderDoesNotEstablishSession() async {
        let credentials = MemoryCredentials(nil)
        let session = makeSession(credentials, firebase: FixtureFirebase(proof: nil))
        let attempts = await Exercise.run([]) { await session.signIn(.apple) }
        XCTAssertEqual(attempts?.count, 0)
        XCTAssertNil(credentials.value)
        XCTAssertNil(session.registration)
        XCTAssertNil(session.message)
    }

}


@MainActor
private struct FixtureFirebase: FirebaseProofProvider {
    let value: String?
    init(proof: String?) { value = proof }
    func proof(for provider: SocialProvider) async throws -> String? { value }
    func clear() { }
}
