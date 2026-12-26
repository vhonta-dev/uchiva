import Foundation

public struct QueuedWatchAction: Codable, Equatable, Sendable {
    public let game: GameReference
    public let command: WatchCommand
    public var attempted: Bool

    public init(game: GameReference, command: WatchCommand, attempted: Bool = false) {
        self.game = game
        self.command = command
        self.attempted = attempted
    }
}

public struct WatchOutbox: Codable, Equatable, Sendable {
    public static let pointLimit = 40
    public var account: WatchAccount?
    public var selected: GameReference?
    public private(set) var points: [QueuedWatchAction] = []
    public var management: QueuedWatchAction?
    public var deferredUndo: QueuedWatchAction?
    public var pendingCreateGame: WatchCreateGameRequest?

    public init(account: WatchAccount? = nil, selected: GameReference? = nil) {
        self.account = account
        self.selected = selected
    }

    public mutating func scope(to account: WatchAccount?) {
        guard self.account != account else { return }
        self = WatchOutbox(account: account)
    }

    @discardableResult
    public mutating func append(_ action: QueuedWatchAction) -> Bool {
        guard account != nil, action.command.action == .point, points.count < Self.pointLimit else { return false }
        if action.command.version != nil && points.contains(where: { $0.game == action.game }) { return false }
        points.append(action)
        return true
    }

    public mutating func markFirstAttempted() -> QueuedWatchAction? {
        guard !points.isEmpty else { return nil }
        points[0].attempted = true
        return points[0]
    }

    public mutating func confirm(game: GameReference, ids: Set<String>) {
        points.removeAll { $0.game == game && ids.contains($0.command.id) }
    }

    @discardableResult
    public mutating func removeUnsent(_ point: QueuedWatchAction) -> Bool {
        guard let index = points.lastIndex(where: { $0.game == point.game }),
              points[index] == point, !points[index].attempted
        else { return false }
        points.remove(at: index)
        return true
    }

    public mutating func discardPoints(in game: GameReference) {
        points.removeAll { $0.game == game }
    }

    public func projected(_ snapshot: WatchSnapshot) -> [WatchSnapshot.Score] {
        let pending = points.filter {
            $0.game == snapshot.game.reference &&
                ($0.command.modeVersion ?? 0) == (snapshot.modeVersion ?? 0) &&
                (!snapshot.twoWatch || $0.command.version == snapshot.historyVersion) &&
                !snapshot.recentActionIds.contains($0.command.id)
        }
        guard snapshot.canScore, snapshot.result == nil else { return snapshot.players }
        var players = snapshot.players
        for point in pending {
            guard !ScoringRules.hasWinner(players.map(\.score), target: snapshot.target),
                  let index = players.firstIndex(where: { $0.id == point.command.target }) else { break }
            players[index].score += 1
        }
        return players
    }
}
