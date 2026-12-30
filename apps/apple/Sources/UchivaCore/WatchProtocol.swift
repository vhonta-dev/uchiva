import Foundation

public struct GameReference: Codable, Hashable, Sendable {
    public let competitionId: String
    public let gameId: String

    public init(competitionId: String, gameId: String) {
        self.competitionId = competitionId
        self.gameId = gameId
    }

    public var hasValidIDs: Bool { UUID(uuidString: competitionId) != nil && UUID(uuidString: gameId) != nil }
}

public struct GameInvitation: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let competitionId: String
    public let competitionName: String
    public let gameId: String

    public var game: GameReference { GameReference(competitionId: competitionId, gameId: gameId) }
}

public struct WatchAccount: Codable, Equatable, Sendable {
    public let scope: UUID
    public let playerId: String

    public init(scope: UUID, playerId: String) {
        self.scope = scope
        self.playerId = playerId
    }
}

public enum WatchViewerRole: String, Codable, Equatable, Sendable {
    case player
    case operatorRole = "operator"
}

public struct WatchActiveGame: Codable, Identifiable, Sendable {
    public let gameId: String
    public let competitionId: String
    public let competitionName: String
    public let opponentName: String
    public let ownScore: Int
    public let opponentScore: Int
    public let role: WatchViewerRole?
    public let firstPlayerName: String?
    public let secondPlayerName: String?
    public let firstScore: Int?
    public let secondScore: Int?

    public var id: String { gameId }
    public var game: GameReference { GameReference(competitionId: competitionId, gameId: gameId) }
    public var isOperator: Bool { role == .operatorRole }
    public var displayFirstScore: Int { firstScore ?? ownScore }
    public var displaySecondScore: Int { secondScore ?? opponentScore }
}

public struct WatchOpponentOption: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let role: String
    public let wins: Int
    public let inActiveGame: Bool
    public let twoWatchEligible: Bool

    public var isGuest: Bool { role == "guest" }
    public var isOperator: Bool { role == "operator" }

    public var initials: String {
        let parts = name.split(whereSeparator: { $0.isWhitespace })
        if parts.count >= 2, let a = parts.first?.first, let b = parts.last?.first {
            return "\(a)\(b)".uppercased()
        }
        return String(name.prefix(2)).uppercased()
    }

    public init(
        id: String,
        name: String,
        role: String,
        wins: Int,
        inActiveGame: Bool,
        twoWatchEligible: Bool
    ) {
        self.id = id
        self.name = name
        self.role = role
        self.wins = wins
        self.inActiveGame = inActiveGame
        self.twoWatchEligible = twoWatchEligible
    }
}

public struct WatchCompetitionSetup: Codable, Identifiable, Equatable, Sendable {
    public let competitionId: String
    public let competitionName: String
    public let defaultTarget: Int
    public let viewerRole: WatchViewerRole?
    public let lastOpponentId: String?
    public let opponents: [WatchOpponentOption]

    public var id: String { competitionId }
    public var availableCount: Int { opponents.filter { !$0.inActiveGame }.count }
    public var leader: WatchOpponentOption? {
        opponents.max { lhs, rhs in
            if lhs.wins != rhs.wins { return lhs.wins < rhs.wins }
            return lhs.name > rhs.name
        }
    }

    public init(
        competitionId: String,
        competitionName: String,
        defaultTarget: Int,
        viewerRole: WatchViewerRole? = nil,
        lastOpponentId: String? = nil,
        opponents: [WatchOpponentOption]
    ) {
        self.competitionId = competitionId
        self.competitionName = competitionName
        self.defaultTarget = defaultTarget
        self.viewerRole = viewerRole
        self.lastOpponentId = lastOpponentId
        self.opponents = opponents
    }
}

public struct WatchCreateGameRequest: Codable, Equatable, Sendable {
    public let actionId: String
    public let competitionId: String
    public let opponentId: String
    public let target: Int
    public let scoringMode: ScoringMode

    public init(
        actionId: String = UUID().uuidString.lowercased(),
        competitionId: String,
        opponentId: String,
        target: Int,
        scoringMode: ScoringMode
    ) {
        self.actionId = actionId
        self.competitionId = competitionId
        self.opponentId = opponentId
        self.target = target
        self.scoringMode = scoringMode
    }

    public var valid: Bool {
        UUID(uuidString: actionId) != nil &&
            UUID(uuidString: competitionId) != nil &&
            UUID(uuidString: opponentId) != nil &&
            (target == 11 || target == 21) &&
            (scoringMode == .single || scoringMode == .twoWatch)
    }
}

public struct WatchOffers: Codable, Sendable {
    public let created: GameReference?
    public let invitations: [GameInvitation]
    public let activeGames: [WatchActiveGame]?
    public let openCompetitions: [WatchCompetitionSetup]?

    public init(
        created: GameReference?,
        invitations: [GameInvitation],
        activeGames: [WatchActiveGame]? = nil,
        openCompetitions: [WatchCompetitionSetup]? = nil
    ) {
        self.created = created
        self.invitations = invitations
        self.activeGames = activeGames
        self.openCompetitions = openCompetitions
    }
}

public enum ScoringMode: String, Codable, CaseIterable, Identifiable, Sendable {
    case single
    case twoWatch = "two-watch"
    case courtside

    public var id: String { rawValue }
}

public enum ErrorParamValue: Codable, Equatable, Hashable, Sendable {
    case string(String)
    case int(Int)
    case double(Double)

    public var intValue: Int? {
        switch self {
        case .int(let value): value
        case .double(let value): Int(value)
        case .string(let value): Int(value)
        }
    }

    public var stringValue: String {
        switch self {
        case .string(let value): value
        case .int(let value): String(value)
        case .double(let value): String(value)
        }
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let intValue = try? container.decode(Int.self) {
            self = .int(intValue)
        } else if let doubleValue = try? container.decode(Double.self) {
            self = .double(doubleValue)
        } else {
            self = .string(try container.decode(String.self))
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let value): try container.encode(value)
        case .int(let value): try container.encode(value)
        case .double(let value): try container.encode(value)
        }
    }
}

public struct WatchSnapshot: Codable, Sendable {
    public struct Identity: Codable, Equatable, Sendable {
        public let accountId: String
        public let competitionId: String
        public let gameId: String

        public var reference: GameReference { GameReference(competitionId: competitionId, gameId: gameId) }
    }

    public struct Score: Codable, Identifiable, Sendable {
        public let id: String
        public let name: String
        public var score: Int
        public let isGuest: Bool?

        public init(id: String, name: String, score: Int, isGuest: Bool? = nil) {
            self.id = id
            self.name = name
            self.score = score
            self.isGuest = isGuest
        }
    }

    public struct Correction: Codable, Equatable, Sendable {
        public let targetId: String
        public let label: String
        public let playerId: String?
        public let kind: String?
        public let playerName: String?

        public init(
            targetId: String,
            label: String,
            playerId: String? = nil,
            kind: String? = nil,
            playerName: String? = nil
        ) {
            self.targetId = targetId
            self.label = label
            self.playerId = playerId
            self.kind = kind
            self.playerName = playerName
        }

        public var isAwardPoint: Bool {
            if let kind { return kind == "award_point" }
            return label.hasPrefix("Point for ")
        }

        public var isAbandon: Bool {
            if let kind { return kind == "abandon" }
            return label == "Abandon game"
        }

        public var resolvedPlayerName: String? {
            if let playerName, !playerName.isEmpty { return playerName }
            if kind == nil, label.hasPrefix("Point for ") {
                let extracted = String(label.dropFirst("Point for ".count))
                return extracted.isEmpty ? nil : extracted
            }
            return nil
        }
    }

    public struct Successor: Codable, Sendable {
        public let gameId: String
        public let createdRevision: Int

        public init(gameId: String, createdRevision: Int) {
            self.gameId = gameId
            self.createdRevision = createdRevision
        }
    }

    public let game: Identity
    public let revision: Int
    public let competitionOpen: Bool
    public let target: Int
    public let players: [Score]
    public let viewerRole: WatchViewerRole?
    public let result: String?
    public let organizerId: String
    public let organizerName: String?
    public let canScore: Bool
    public let canTakeOver: Bool
    public let recentActionIds: [String]
    public let historyVersion: Int
    public let undo: Correction?
    public let redo: Correction?
    public let dismissalRevision: Int?
    public let canFinish: Bool
    public let canRematch: Bool
    public let rematch: Successor?
    public let firstServerId: String?
    public let scoringMode: ScoringMode?
    public let modeVersion: Int?
    public let canChangeScoringMode: Bool?
    public let canAbandon: Bool?
    public let winnerId: String?

    public var isOperator: Bool {
        viewerRole == .operatorRole || !players.contains(where: { $0.id == game.accountId })
    }

    public var confirmedWearerWin: Bool {
        guard let result, !isOperator else { return false }
        if let winnerId { return winnerId == game.accountId }
        // Older phones omit the winner ID. Use the confirmed result and winning score.
        guard let wearer = players.first(where: { $0.id == game.accountId }),
              let opponent = players.first(where: { $0.id != game.accountId }) else { return false }
        return result == "\(wearer.name) wins" && wearer.score > opponent.score &&
            ScoringRules.hasWinner([wearer.score, opponent.score], target: target)
    }

    public var twoWatch: Bool { scoringMode == .twoWatch }
    public var isCourtside: Bool { scoringMode == .courtside }

    public func matches(_ reference: GameReference, account: WatchAccount) -> Bool {
        game.reference == reference && game.accountId == account.playerId && revision >= 0 &&
            players.count == 2 && Set(players.map(\.id)).count == 2 && players.allSatisfy { $0.score >= 0 }
    }
}

public struct WatchCommand: Codable, Equatable, Sendable {
    public enum Action: String, Codable, Sendable {
        case point, undo, redo, takeover, finish, rematch, scoringMode, abandon
    }

    public let id: String
    public let action: Action
    public let target: String?
    public let version: Int?

    public let modeVersion: Int?
    public let mode: ScoringMode?

    public init(
        action: Action, target: String? = nil, version: Int? = nil, id: String = UUID().uuidString.lowercased(),
        modeVersion: Int? = nil, mode: ScoringMode? = nil
    ) {
        self.id = id
        self.action = action
        self.target = target
        self.version = version
        self.modeVersion = modeVersion
        self.mode = mode
    }

    public var valid: Bool {
        guard UUID(uuidString: id) != nil, modeVersion.map({ $0 >= 0 }) ?? true else { return false }
        let hasTarget = target.flatMap(UUID.init(uuidString:)) != nil
        let hasVersion = version.map { $0 >= 0 } ?? false
        switch action {
        case .point: return hasTarget && (version == nil || hasVersion)
        case .undo, .redo: return hasTarget && hasVersion
        case .takeover, .abandon: return target == nil && version == nil
        case .finish, .rematch: return target == nil && hasVersion
        case .scoringMode: return target == nil && version == nil && modeVersion != nil && mode != nil
        }
    }
}

public struct WatchRequest: Codable, Sendable {
    public enum Operation: String, Codable, Sendable {
        case offers, snapshot, command, openOnPhone, watchSetup, createGame
    }

    public static let currentVersion = 1
    public static let scoringProtocolVersion = 5
    public static let readinessContextKey = "uchiva-two-watch-scoring"
    public let scoringProtocol: Int?
    public let version: Int
    public let operation: Operation
    public let account: WatchAccount?
    public let game: GameReference?
    public let command: WatchCommand?
    public let invitationId: String?
    public let createGame: WatchCreateGameRequest?

    public init(
        operation: Operation, account: WatchAccount? = nil, game: GameReference? = nil,
        command: WatchCommand? = nil, invitationId: String? = nil,
        createGame: WatchCreateGameRequest? = nil
    ) {
        version = Self.currentVersion
        scoringProtocol = Self.scoringProtocolVersion
        self.operation = operation
        self.account = account
        self.game = game
        self.command = command
        self.invitationId = invitationId
        self.createGame = createGame
    }
}

public struct WatchReply: Codable, Sendable {
    public enum Status: String, Codable, Sendable {
        case ok, saved, signedOut, differentAccount, incompatible, rejected, missing, unavailable
    }

    public let version: Int
    public let status: Status
    public let account: WatchAccount?
    public var offers: WatchOffers?
    public var snapshot: WatchSnapshot?
    public var successor: WatchSnapshot.Successor?
    public var competitions: [WatchCompetitionSetup]?
    public var actionId: String?
    public var message: String?
    public var code: String?
    public var messageKey: String?
    public var params: [String: ErrorParamValue]?

    public init(
        status: Status,
        account: WatchAccount? = nil,
        message: String? = nil,
        code: String? = nil,
        messageKey: String? = nil,
        params: [String: ErrorParamValue]? = nil
    ) {
        version = WatchRequest.currentVersion
        self.status = status
        self.account = account
        self.message = message
        self.code = code
        self.messageKey = messageKey
        self.params = params
    }
}

public struct WatchHint: Codable, Sendable {
    public static let contextKey = "uchiva-watch"
    public let version: Int
    public let account: WatchAccount?
    public let game: GameReference?
    public let revision: Int?
    public let snapshot: WatchSnapshot?

    public init(
        account: WatchAccount?,
        game: GameReference? = nil,
        revision: Int? = nil,
        snapshot: WatchSnapshot? = nil
    ) {
        version = WatchRequest.currentVersion
        self.account = account
        self.game = game
        self.revision = revision
        self.snapshot = snapshot
    }
}
