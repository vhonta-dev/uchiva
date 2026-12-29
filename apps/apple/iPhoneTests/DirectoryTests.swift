import Foundation
import UchivaCore
import XCTest
@testable import Uchiva

@MainActor
final class DirectoryTests: XCTestCase {
    func testNamedRelationshipsAuthorizeOnlyCurrentFriendPhotoRequests() async throws {
        let maya = Player(id: "00000000-0000-4000-8000-000000000001", displayName: "Maya")
        let alex = Player(id: "00000000-0000-4000-8000-000000000002", displayName: "Alex")
        let sam = Player(id: "00000000-0000-4000-8000-000000000003", displayName: "Sam")
        let credentials = MemoryCredentials(StoredSession(
            scope: UUID(), access: .init(token: "access", expiresAt: 4102444800), refresh: "refresh", player: maya
        ))
        let session = makeSession(credentials)
        let directory = Directory(session: session)
        let gif = try XCTUnwrap(Data(base64Encoded: "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"))
        let recorded = await Exercise.run([
            .init(path: "/api/me", token: "access", reply: #"{"player":{"id":"\#(maya.id)","displayName":"Maya"}}"#),
            .init(path: "/api/me/friendships", token: "access", reply: #"{"relationships":[{"playerId":"\#(alex.id)","displayName":"Alex","status":"outgoing"}]}"#),
            .init(path: "/api/players/search", token: "access", reply: #"{"players":[{"id":"\#(sam.id)","displayName":"Sam"}]}"#),
            .init(path: "/api/competitions/roster-suggestions", token: "access", reply: #"{"players":[{"id":"\#(sam.id)","displayName":"Sam"}]}"#),
            .init(path: "/api/me/friendships", token: "access", reply: #"{"relationships":[{"playerId":"\#(alex.id)","displayName":"Alex","status":"friends"}]}"#),
            .init(path: "/api/players/\(alex.id)/avatar", token: "access", reply: nil, photo: gif),
            .init(path: "/api/me/friendships", token: "access", reply: #"{"relationships":[]}"#),
            .init(path: "/api/session/logout", token: "refresh", reply: "", status: 204),
        ]) {
            await session.restore()
            await directory.load()
            XCTAssertEqual(directory.relationships?.first?.player, alex)
            XCTAssertNotNil(directory.avatarRequest(for: maya))
            XCTAssertNil(directory.avatarRequest(for: alex))
            let players = try? await directory.search("Sa")
            XCTAssertEqual(players, [sam])
            let suggestions = try? await directory.rosterSuggestions()
            XCTAssertEqual(suggestions, [sam])
            XCTAssertNil(directory.avatarRequest(for: sam))
            await directory.load()
            guard let accepted = directory.avatarRequest(for: alex) else {
                XCTFail("Accepted friendship did not enable a photo request")
                return
            }
            let image = await directory.avatarImage(accepted)
            XCTAssertNotNil(image)
            await directory.load()
            XCTAssertNil(directory.avatarRequest(for: alex))
            let stale = await directory.avatarImage(accepted)
            XCTAssertNil(stale)
            await session.signOut()
            XCTAssertNil(directory.avatarRequest(for: maya))
        }
        let bodies = try XCTUnwrap(recorded)
        let query = try JSONDecoder().decode([String: String].self, from: XCTUnwrap(bodies.first))
        XCTAssertEqual(query, ["query": "Sa"])
    }
}
