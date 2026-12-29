public enum RosterRole: String, Codable, Equatable, Sendable {
    case player
    case operatorRole = "operator"
    case guest
}

public struct Player: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let displayName: String
    public let role: RosterRole?

    public init(id: String, displayName: String, role: RosterRole? = nil) {
        self.id = id
        self.displayName = displayName
        self.role = role
    }

    public var resolvedRole: RosterRole { role ?? .player }
    public var isCompetitor: Bool { true }
    public var isGuest: Bool { resolvedRole == .guest }
    public var isOperator: Bool { resolvedRole == .operatorRole }
}
