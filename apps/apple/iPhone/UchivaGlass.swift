import SwiftUI
import UchivaCore

extension View {
    @ViewBuilder
    func uchivaGlassCapsule(interactive: Bool = false) -> some View {
        if #available(iOS 26, *) {
            if interactive {
                self.glassEffect(.regular.interactive(), in: .capsule)
            } else {
                self.glassEffect(.regular, in: .capsule)
            }
        } else {
            self
                .background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(UchivaColor.border.opacity(0.6), lineWidth: 1))
        }
    }

    @ViewBuilder
    func uchivaGlassCard(cornerRadius: CGFloat = 22) -> some View {
        if #available(iOS 26, *) {
            self.glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
        } else {
            self
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .stroke(UchivaColor.border.opacity(0.6), lineWidth: 1)
                )
        }
    }

    @ViewBuilder
    func uchivaGlassButton(prominent: Bool = false) -> some View {
        if #available(iOS 26, *) {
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
}

struct UchivaGlassBar<Content: View>: View {
    let spacing: CGFloat
    @ViewBuilder let content: () -> Content

    init(spacing: CGFloat = 8, @ViewBuilder content: @escaping () -> Content) {
        self.spacing = spacing
        self.content = content
    }

    var body: some View {
        if #available(iOS 26, *) {
            GlassEffectContainer(spacing: spacing) {
                content()
            }
        } else {
            content()
        }
    }
}

/// Championship Shimmer & Rim Sweep: luminous cranberry→rose→ice perimeter light sweep
/// plus a soft diagonal card sheen and subtle settle pop on a confirmed victory.
struct ChampionshipSweepOverlay: View {
    let active: Bool
    let animate: Bool
    let cornerRadius: CGFloat
    let onCelebrated: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var startedAt: Date?

    var body: some View {
        if active {
            GeometryReader { geometry in
                let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                ZStack {
                    if let startedAt, !reduceMotion {
                        TimelineView(.animation(minimumInterval: 1.0 / 60.0)) { timeline in
                            let elapsed = timeline.date.timeIntervalSince(startedAt)
                            let progress = min(1.0, max(0.0, elapsed / 1.15))
                            let fade = progress < 0.78 ? 1.0 : (1.0 - progress) / 0.22
                            if progress < 1.0 {
                                ZStack {
                                    // Soft diagonal sheen
                                    Rectangle()
                                        .fill(
                                            LinearGradient(
                                                colors: [
                                                    .clear,
                                                    .white.opacity(0.22 * fade),
                                                    UchivaColor.rose.opacity(0.18 * fade),
                                                    .clear,
                                                ],
                                                startPoint: .topLeading,
                                                endPoint: .bottomTrailing
                                            )
                                        )
                                        .frame(width: geometry.size.width * 0.7)
                                        .offset(x: geometry.size.width * (-0.9 + 2.2 * progress))
                                        .clipShape(shape)

                                    // Perimeter rim light sweep
                                    shape
                                        .stroke(
                                            AngularGradient(
                                                stops: [
                                                    .init(color: .clear, location: 0.0),
                                                    .init(color: .clear, location: 0.56),
                                                    .init(color: UchivaColor.action.opacity(0.9 * fade), location: 0.78),
                                                    .init(color: .white.opacity(0.95 * fade), location: 0.92),
                                                    .init(color: .clear, location: 1.0),
                                                ],
                                                center: .center,
                                                angle: .degrees(progress * 360 - 90)
                                            ),
                                            lineWidth: 2.5
                                        )
                                }
                            }
                        }
                    }
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .task(id: animate) {
                guard animate else { return }
                if !reduceMotion {
                    startedAt = .now
                    try? await Task.sleep(for: .milliseconds(1200))
                }
                onCelebrated()
            }
        }
    }
}
