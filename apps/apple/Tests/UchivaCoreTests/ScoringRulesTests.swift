import Testing
import UchivaCore

@Test func serviceFollowsFirstServerAtRegularChangesAndDeuce() {
    let players = ["maya", "eli"]
    #expect(ScoringRules.nextServer(first: "eli", players: players, scores: [0, 0], target: 11) == "eli")
    #expect(ScoringRules.nextServer(first: "eli", players: players, scores: [1, 1], target: 11) == "maya")
    #expect(ScoringRules.nextServer(first: "eli", players: players, scores: [10, 10], target: 11) == "eli")
    #expect(ScoringRules.nextServer(first: "eli", players: players, scores: [11, 10], target: 11) == "maya")
    #expect(ScoringRules.nextServer(first: "eli", players: players, scores: [12, 10], target: 11) == nil)
    #expect(ScoringRules.nextServer(first: "eli", players: players, scores: [3, 2], target: 21) == "maya")
    #expect(ScoringRules.switchHands([3, 2], target: 21))
    #expect(!ScoringRules.switchHands([22, 20], target: 21))
}
