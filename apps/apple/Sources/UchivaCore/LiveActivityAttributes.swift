#if canImport(ActivityKit) && os(iOS)
import ActivityKit
import Foundation

public struct UchivaLiveActivityAttributes: ActivityAttributes, Sendable {
    public struct ContentState: Codable, Hashable, Sendable {
        public let firstPlayerName: String
        public let secondPlayerName: String
        public let firstScore: Int
        public let secondScore: Int
        public let servingIndex: Int?
        public let servesRemaining: Int
        public let servesTotal: Int
        public let switchHands: Bool
        public let isMatchPoint: Bool
        public let resultText: String?
        public let languageCode: String?
        public let finishKind: String?
        public let winnerName: String?

        public var isFinished: Bool { finishKind != nil || resultText != nil }

        public init(
            firstPlayerName: String,
            secondPlayerName: String,
            firstScore: Int,
            secondScore: Int,
            servingIndex: Int?,
            servesRemaining: Int,
            servesTotal: Int,
            switchHands: Bool,
            isMatchPoint: Bool,
            resultText: String?,
            languageCode: String? = nil,
            finishKind: String? = nil,
            winnerName: String? = nil
        ) {
            self.firstPlayerName = firstPlayerName
            self.secondPlayerName = secondPlayerName
            self.firstScore = firstScore
            self.secondScore = secondScore
            self.servingIndex = servingIndex
            self.servesRemaining = servesRemaining
            self.servesTotal = servesTotal
            self.switchHands = switchHands
            self.isMatchPoint = isMatchPoint
            self.resultText = resultText
            self.languageCode = languageCode
            self.finishKind = finishKind
            self.winnerName = winnerName
        }
    }

    public let competitionId: String
    public let gameId: String
    public let competitionName: String
    public let target: Int
    public let startedAt: Date

    public var deepLinkURL: URL? {
        URL(string: "uchiva://game/\(competitionId)/\(gameId)")
    }

    public init(
        competitionId: String,
        gameId: String,
        competitionName: String,
        target: Int,
        startedAt: Date
    ) {
        self.competitionId = competitionId
        self.gameId = gameId
        self.competitionName = competitionName
        self.target = target
        self.startedAt = startedAt
    }
}
#endif
