import SwiftUI
import UchivaCore

private let rose = Color(uchiva: UchivaTokens.rose)
private let cranberry = Color(uchiva: UchivaTokens.Dark.action)
private let ice = Color(uchiva: UchivaTokens.Dark.text)

extension View {
    @ViewBuilder
    func watchGlassButton(prominent: Bool = false) -> some View {
        if #available(watchOS 26, *) {
            if prominent {
                self.buttonStyle(.glassProminent)
            } else {
                self.buttonStyle(.glass)
            }
        } else {
            if prominent {
                self.buttonStyle(.borderedProminent)
            } else {
                self.buttonStyle(.bordered)
            }
        }
    }

    @ViewBuilder
    func watchGlassPill(tint: Color) -> some View {
        if #available(watchOS 26, *) {
            self.glassEffect(.regular.tint(tint.opacity(0.28)), in: .capsule)
        } else {
            self
                .background(tint.opacity(0.26), in: Capsule())
                .overlay(Capsule().stroke(tint.opacity(0.45), lineWidth: 1))
        }
    }
}

/// An edge wave follows the exact Apple Watch display curvature via ContainerRelativeShape.
struct SwitchHandsWave: View {
    let startedAt: Date?

    var body: some View {
        ZStack {
            ContainerRelativeShape()
                .strokeBorder(rose.opacity(0.75), lineWidth: 1.5)
            if let startedAt {
                TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
                    let elapsed = timeline.date.timeIntervalSince(startedAt)
                    let progress = min(1.25, max(0, elapsed / 0.82 * 1.25))
                    let start = min(1, max(0, progress - 0.25))
                    let end = min(1, progress)
                    ContainerRelativeShape()
                        .inset(by: 1)
                        .trim(from: start, to: end)
                        .stroke(rose.opacity(0.45), style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    ContainerRelativeShape()
                        .inset(by: 1)
                        .trim(from: min(end, start + 0.12), to: end)
                        .stroke(ice, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                }
            }
        }
        .padding(3)
    }
}

/// Championship Shimmer & Rim Sweep: a single luminous cranberry→rose→ice perimeter light
/// hugging ContainerRelativeShape on a confirmed wearer victory.
struct VictorySweep: View {
    let startedAt: Date?

    var body: some View {
        ZStack {
            ContainerRelativeShape()
                .strokeBorder(cranberry.opacity(0.65), lineWidth: 1.5)
            if let startedAt {
                TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
                    let elapsed = timeline.date.timeIntervalSince(startedAt)
                    let progress = min(1.0, max(0, elapsed / 1.15))
                    let fade = progress < 0.78 ? 1.0 : (1.0 - progress) / 0.22
                    if progress < 1.0 {
                        ContainerRelativeShape()
                            .inset(by: 1.5)
                            .stroke(
                                AngularGradient(
                                    stops: [
                                        .init(color: .clear, location: 0.0),
                                        .init(color: .clear, location: 0.55),
                                        .init(color: cranberry.opacity(0.9 * fade), location: 0.78),
                                        .init(color: ice.opacity(0.95 * fade), location: 0.92),
                                        .init(color: .clear, location: 1.0),
                                    ],
                                    center: .center,
                                    angle: .degrees(progress * 360 - 90)
                                ),
                                lineWidth: 3.5
                            )
                    }
                }
            }
        }
        .padding(3)
    }
}
