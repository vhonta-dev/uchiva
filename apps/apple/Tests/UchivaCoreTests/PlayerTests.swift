import Foundation
import Testing
import UchivaCore

@Test func decodesPlayerWithoutAvatar() throws {
    let sample = Data(#"{"id":"maya","displayName":"Maya","avatarUrl":null}"#.utf8)
    let player = try JSONDecoder().decode(Player.self, from: sample)
    #expect(player == Player(id: "maya", displayName: "Maya"))
}
