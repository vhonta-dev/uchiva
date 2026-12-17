public struct Player: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let displayName: String
    public let avatarUrl: String?

    public init(id: String, displayName: String, avatarUrl: String? = nil) {
        self.id = id
        self.displayName = displayName
        self.avatarUrl = avatarUrl
    }
}
