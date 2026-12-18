import SwiftUI
import UchivaCore

private let rose = Color(uchiva: UchivaTokens.rose)
private let ice = Color(uchiva: UchivaTokens.headerText)

/// An edge wave follows the rounded display shape, leaving the score untouched.
struct SwitchHandsWave: View {
    let startedAt: Date?

    var body: some View {
        let boundary = RoundedRectangle(cornerRadius: 34, style: .continuous)
        ZStack {
            boundary.strokeBorder(rose.opacity(0.75), lineWidth: 1.5)
            if let startedAt {
                TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
                    let elapsed = timeline.date.timeIntervalSince(startedAt)
                    let progress = min(1.25, max(0, elapsed / 0.82 * 1.25))
                    let start = min(1, max(0, progress - 0.25))
                    let end = min(1, progress)
                    boundary.trim(from: start, to: end)
                        .stroke(rose.opacity(0.45), style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    boundary.trim(from: min(end, start + 0.12), to: end)
                        .stroke(ice, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                }
            }
        }
        .padding(3)
    }
}

/// One compact burst behind the result. No particle timer lives beyond the victory cue.
struct VictoryBurst: View {
    let startedAt: Date

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
            Canvas { context, size in
                let phase = min(1, max(0, timeline.date.timeIntervalSince(startedAt) / 1.1))
                let progress = 1 - pow(1 - phase, 2)
                let alpha = (1 - progress) * 0.7
                let center = CGPoint(x: size.width / 2, y: size.height / 2)
                let radius = min(size.width, size.height) * (0.25 + 0.21 * progress)
                let circle = Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius,
                                                   width: radius * 2, height: radius * 2))
                context.stroke(circle, with: .color(rose.opacity(alpha * 0.7)), lineWidth: 1.5)
                for index in 0..<12 {
                    let angle = Double(index * 30 + 15) * .pi / 180
                    let end = radius + 7 * (1 - progress)
                    var ray = Path()
                    ray.move(to: CGPoint(x: center.x + cos(angle) * radius, y: center.y + sin(angle) * radius))
                    ray.addLine(to: CGPoint(x: center.x + cos(angle) * end, y: center.y + sin(angle) * end))
                    context.stroke(ray, with: .color((index.isMultiple(of: 3) ? ice : rose).opacity(alpha)),
                                   style: StrokeStyle(lineWidth: 2, lineCap: .round))
                }
            }
        }
    }
}
