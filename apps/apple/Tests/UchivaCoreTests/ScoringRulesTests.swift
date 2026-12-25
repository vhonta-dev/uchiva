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
    #expect(ScoringRules.serveTurn([0, 0], target: 11) == ServeTurn(total: 2, remaining: 2))
    #expect(ScoringRules.serveTurn([1, 0], target: 11) == ServeTurn(total: 2, remaining: 1))
    #expect(ScoringRules.serveTurn([10, 10], target: 11) == ServeTurn(total: 1, remaining: 1))
    #expect(ScoringRules.serveTurn([11, 9], target: 11) == nil)
    #expect(!ScoringRules.isMatchPoint([9, 8], target: 11))
    #expect(ScoringRules.isMatchPoint([10, 9], target: 11))
    #expect(!ScoringRules.isMatchPoint([10, 10], target: 11))
    #expect(ScoringRules.isMatchPoint([11, 10], target: 11))
    #expect(!ScoringRules.isMatchPoint([12, 10], target: 11))
}
