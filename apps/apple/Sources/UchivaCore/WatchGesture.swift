import Foundation

public struct WatchTouch: Sendable {
    public let time: TimeInterval
    public let x: Double
    public let y: Double

    public init(time: TimeInterval, x: Double, y: Double) {
        self.time = time
        self.x = x
        self.y = y
    }
}

public enum WatchGesture: Equatable, Sendable {
    case wearerPoint, opponentPoint, topCardPoint, bottomCardPoint, hold, management

    public static func classify(_ samples: [WatchTouch], width: Double, contacts: Int, released: Bool) -> Self? {
        guard contacts == 1, released, let first = samples.first, let last = samples.last else { return nil }
        let duration = last.time - first.time
        let travel = samples.reduce(0.0) { max($0, hypot($1.x - first.x, $1.y - first.y)) }
        guard duration >= 0 else { return nil }
        if travel <= 8 {
            if duration >= 0.6 { return .hold }
            return duration <= 0.35 ? .wearerPoint : nil
        }

        let dx = last.x - first.x
        let dy = last.y - first.y
        if dy <= -24, -dy >= abs(dx) * 1.7 { return .management }
        guard dx < 0, -dx >= abs(dy) * 1.7, duration <= 0.6, -dx >= width * 0.28 else { return nil }
        if -dx >= width * 0.45 { return .opponentPoint }

        let anchor = samples.first(where: { last.time - $0.time <= 0.1 && $0.time < last.time }) ??
            samples.last(where: { $0.time < last.time })
        guard let anchor, (anchor.x - last.x) / (last.time - anchor.time) >= 250 else { return nil }
        return .opponentPoint
    }

    public static func classifyOperator(
        _ samples: [WatchTouch],
        cardAreaHeight: Double,
        contacts: Int,
        released: Bool
    ) -> Self? {
        guard contacts == 1, released, let first = samples.first, let last = samples.last else { return nil }
        let duration = last.time - first.time
        let travel = samples.reduce(0.0) { max($0, hypot($1.x - first.x, $1.y - first.y)) }
        guard duration >= 0 else { return nil }
        if travel <= 8 {
            if duration >= 0.6 { return .hold }
            guard duration <= 0.35, cardAreaHeight > 0, first.y >= 0, first.y <= cardAreaHeight else { return nil }
            let yFraction = first.y / cardAreaHeight
            if yFraction < 0.46 { return .topCardPoint }
            if yFraction > 0.54 { return .bottomCardPoint }
            return nil
        }
        let dx = last.x - first.x
        let dy = last.y - first.y
        if dy <= -24, -dy >= abs(dx) * 1.7 { return .management }
        return nil
    }
}
