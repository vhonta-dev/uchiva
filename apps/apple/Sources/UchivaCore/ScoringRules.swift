public enum ScoringRules {
    public static func nextServer(
        first: String?, players: [String], scores: [Int], target: Int
    ) -> String? {
        guard let first, players.count == 2, scores.count == 2, let firstIndex = players.firstIndex(of: first),
              target == 11 || target == 21, scores.allSatisfy({ $0 >= 0 }), !hasWinner(scores, target: target)
        else { return nil }
        let total = scores[0] + scores[1]
        let deuce = 2 * (target - 1)
        let interval = target == 11 ? 2 : 5
        let turns = min(scores[0], scores[1]) >= target - 1 ? deuce / interval + total - deuce : total / interval
        return players[(firstIndex + turns) % 2]
    }

    public static func hasWinner(_ scores: [Int], target: Int) -> Bool {
        guard scores.count == 2 else { return false }
        let leader = max(scores[0], scores[1])
        return leader >= target && leader - min(scores[0], scores[1]) >= 2
    }

    public static func switchHands(_ scores: [Int], target: Int) -> Bool {
        guard scores.count == 2, !hasWinner(scores, target: target) else { return false }
        let total = scores[0] + scores[1]
        return total > 0 && (min(scores[0], scores[1]) >= target - 1 || total % (target == 11 ? 2 : 5) == 0)
    }
}
