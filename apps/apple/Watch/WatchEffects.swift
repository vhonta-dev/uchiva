import SwiftUI
import UchivaCore

private let rose = Color(uchiva: UchivaTokens.rose)
private let cranberry = Color(uchiva: UchivaTokens.Dark.action)
private let ice = Color(uchiva: UchivaTokens.Dark.text)
private let darkCanvas = Color(uchiva: 0x060A14)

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
            self.glassEffect(.regular.tint(tint.opacity(0.32)), in: .capsule)
        } else {
            self
                .background(tint.opacity(0.28), in: Capsule())
                .overlay(Capsule().stroke(tint.opacity(0.55), lineWidth: 1))
        }
    }
}

/// Center floating switch-hands cue: a brief soft rose pulse and crisp floating capsule
/// that stays clear of hardware corners and vertical-page scroll indicators.
struct SwitchHandsOverlay: View {
    let startedAt: Date?
    @Environment(\.locale) private var locale

    var body: some View {
        if let startedAt {
            TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
                let elapsed = timeline.date.timeIntervalSince(startedAt)
                let duration = 1.45
                let progress = min(1.0, max(0.0, elapsed / duration))
                if progress < 1.0 {
                    let opacity: Double = {
                        if progress < 0.2 { return progress / 0.2 }
                        if progress > 0.72 { return max(0, (1.0 - progress) / 0.28) }
                        return 1.0
                    }()
                    let scale: CGFloat = {
                        if progress < 0.22 {
                            let t = progress / 0.22
                            return 0.84 + 0.20 * sin(t * .pi / 2)
                        }
                        if progress < 0.38 {
                            let t = (progress - 0.22) / 0.16
                            return 1.04 - 0.04 * t
                        }
                        return 1.0
                    }()

                    ZStack {
                        RadialGradient(
                            colors: [rose.opacity(0.26 * opacity), .clear],
                            center: .center,
                            startRadius: 8,
                            endRadius: 135
                        )
                        .ignoresSafeArea()

                        HStack(spacing: 6) {
                            Image(systemName: "arrow.left.arrow.right")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(rose)
                            Text(watchLocalized("watch.switch_hands", locale: locale))
                                .font(UchivaFont.subheading(14, relativeTo: .headline))
                                .foregroundStyle(ice)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(darkCanvas.opacity(0.92), in: Capsule())
                        .overlay(Capsule().stroke(rose.opacity(0.85), lineWidth: 1.75))
                        .shadow(color: .black.opacity(0.55), radius: 10, y: 4)
                        .scaleEffect(scale)
                        .opacity(opacity)
                    }
                }
            }
        }
    }
}

/// Concept 1: Radiant Aura Pulse + Hardware-Curved Inner Halo.
/// Blooms behind the winning score (visible under glass glare) and settles into a steady
/// warm celebratory glow with an explicit continuous corner radius so it never clips sharp.
struct VictoryAuraOverlay: View {
    let startedAt: Date?
    let reduceMotion: Bool

    var body: some View {
        if let startedAt, !reduceMotion {
            TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
                let elapsed = timeline.date.timeIntervalSince(startedAt)
                let progress = min(1.0, max(0.0, elapsed / 1.6))
                let auraOpacity: Double = progress < 0.28
                    ? (progress / 0.28) * 0.88
                    : 0.88 - ((progress - 0.28) / 0.72) * 0.44
                let auraScale: CGFloat = progress < 0.28
                    ? 0.48 + 0.58 * CGFloat(progress / 0.28)
                    : 1.06 - 0.06 * CGFloat((progress - 0.28) / 0.72)
                let rimOpacity: Double = progress < 0.35
                    ? (progress / 0.35) * 0.95
                    : 0.95 - ((progress - 0.35) / 0.65) * 0.33
                let rimScale: CGFloat = progress < 0.35
                    ? 0.90 + 0.10 * CGFloat(progress / 0.35)
                    : 1.0
                auraLayers(
                    auraOpacity: auraOpacity,
                    auraScale: auraScale,
                    rimOpacity: rimOpacity,
                    rimScale: rimScale
                )
            }
        } else {
            auraLayers(auraOpacity: 0.44, auraScale: 1.0, rimOpacity: 0.62, rimScale: 1.0)
        }
    }

    private func auraLayers(
        auraOpacity: Double,
        auraScale: CGFloat,
        rimOpacity: Double,
        rimScale: CGFloat
    ) -> some View {
        let halo = RoundedRectangle(cornerRadius: 34, style: .continuous)
        return ZStack {
            RadialGradient(
                colors: [
                    rose.opacity(0.74 * auraOpacity),
                    cranberry.opacity(0.38 * auraOpacity),
                    .clear,
                ],
                center: UnitPoint(x: 0.5, y: 0.42),
                startRadius: 6,
                endRadius: 135
            )
            .scaleEffect(auraScale)
            .ignoresSafeArea()

            halo
                .stroke(rose.opacity(rimOpacity), lineWidth: 2.5)
                .shadow(color: rose.opacity(0.45 * rimOpacity), radius: 8)
                .scaleEffect(rimScale)
                .padding(.vertical, 8)
                .padding(.leading, 8)
                .padding(.trailing, 11)
                .ignoresSafeArea()
        }
    }
}

/// Subtle breathing halo framing the Uchiva emblem on the idle Courtside Ready Hero.
struct ReadyPulseRing: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var expanded = false

    var body: some View {
        Circle()
            .fill(cranberry.opacity(0.14))
            .overlay(
                Circle()
                    .stroke(rose.opacity(expanded ? 0.85 : 0.42), lineWidth: 2)
            )
            .scaleEffect(expanded ? 1.1 : 1.0)
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.easeInOut(duration: 2.6).repeatForever(autoreverses: true)) {
                    expanded = true
                }
            }
    }
}
