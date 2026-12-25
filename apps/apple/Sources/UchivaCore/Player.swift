public enum RosterRole: String, Codable, Equatable, Sendable {
    case player
    case operatorRole = "operator"
    case guest
}

public struct Player: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let displayName: String
    public let avatarUrl: String?
    public let role: RosterRole?

    public init(id: String, displayName: String, avatarUrl: String? = nil, role: RosterRole? = nil) {
        self.id = id
        self.displayName = displayName
        self.avatarUrl = avatarUrl
        self.role = role
    }

    public var resolvedRole: RosterRole { role ?? .player }
    public var isCompetitor: Bool { resolvedRole != .operatorRole }
    public var isGuest: Bool { resolvedRole == .guest }
    public var isOperator: Bool { resolvedRole == .operatorRole }
}
