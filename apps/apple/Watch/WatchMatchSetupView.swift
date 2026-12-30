import SwiftUI
import UchivaCore

/// Option 2 — Party Roster Deck on Apple Watch:
/// Inline sticky rules pill (`To 11/21` · `Auto 2-Watch`) at the top and 1-tap opponent launch cards.
struct WatchMatchSetupView: View {
    let store: WatchStore
    let competitionId: String
    @Environment(\.locale) private var locale
    @State private var target: Int = 11
    @State private var autoTwoWatch = true
    @State private var initialized = false

    private let ink = Color(uchiva: UchivaTokens.Dark.text)
    private let mutedInk = Color(uchiva: UchivaTokens.Dark.mutedText)
    private let rose = Color(uchiva: UchivaTokens.rose)
    private let gold = Color(uchiva: UchivaTokens.Dark.liveText)
    private let greenInk = Color(uchiva: 0x6EE7B7)
    private let greenFill = Color(uchiva: 0x34D399)
    private let canvasDark = Color(uchiva: 0x060A14)

    private var competition: WatchCompetitionSetup? {
        store.competitionSetup(for: competitionId)
    }

    private let avatarPalette: [Color] = [
        Color(uchiva: 0x2B4A82),
        Color(uchiva: 0x7A2540),
        Color(uchiva: 0x234A3C),
        Color(uchiva: 0x453166),
        Color(uchiva: 0x39465C),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 8) {
                    if let comp = competition {
                        inlineRulesPill

                        if store.startingMatch {
                            HStack(spacing: 6) {
                                ProgressView()
                                Text(watchLocalized("watch.starting_match", locale: locale))
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(mutedInk)
                            }
                            .padding(.vertical, 4)
                        }

                        if let feedback = store.feedbackText(locale: locale) {
                            Text(feedback)
                                .font(.caption2)
                                .foregroundStyle(gold)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 4)
                        }

                        ForEach(Array(comp.opponents.enumerated()), id: \.element.id) { index, opponent in
                            opponentCard(opponent, competition: comp, index: index)
                        }
                    } else if store.loadingSetup {
                        ProgressView(watchLocalized("watch.loading_roster", locale: locale))
                            .padding(.top, 24)
                    } else {
                        Text(watchLocalized("watch.competition_unavailable", locale: locale))
                            .font(.footnote)
                            .foregroundStyle(mutedInk)
                            .padding(.top, 20)
                    }

                    Button(watchLocalized("common.cancel", locale: locale), action: store.closeRoster)
                        .watchGlassButton(prominent: false)
                        .padding(.top, 4)
                }
                .padding(.horizontal, 8)
                .padding(.bottom, 12)
            }
            .foregroundStyle(ink)
            .navigationTitle(competition?.competitionName ?? watchLocalized("watch.pick_opponent", locale: locale))
            .navigationBarTitleDisplayMode(.inline)
            .background(
                LinearGradient(
                    colors: [Color(uchiva: 0x101D35), canvasDark],
                    startPoint: .top,
                    endPoint: .bottom
                )
                .ignoresSafeArea()
            )
            .onAppear {
                if !initialized, let comp = competition {
                    target = comp.defaultTarget == 21 ? 21 : 11
                    initialized = true
                }
            }
            .onChange(of: competition?.defaultTarget) { _, next in
                if !initialized, let next {
                    target = next == 21 ? 21 : 11
                    initialized = true
                }
            }
        }
    }

    private var inlineRulesPill: some View {
        HStack(spacing: 5) {
            Button {
                target = target == 11 ? 21 : 11
            } label: {
                Text(watchLocalized("watch.to_target \(target)", locale: locale))
                    .font(.caption2.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(Color(uchiva: 0x1C2E50), in: Capsule())
            }
            .buttonStyle(.plain)

            Button {
                autoTwoWatch.toggle()
            } label: {
                Text(watchLocalized(autoTwoWatch ? "watch.auto_two_watch" : "watch.one_scorer_short", locale: locale))
                    .font(.caption2.weight(.bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .padding(.horizontal, 4)
                    .background(Color(uchiva: 0x1C2E50), in: Capsule())
            }
            .buttonStyle(.plain)
        }
        .padding(4)
        .background(Color(uchiva: 0x101B31), in: Capsule())
        .overlay(Capsule().stroke(ink.opacity(0.12), lineWidth: 1))
    }

    private func opponentCard(
        _ opponent: WatchOpponentOption,
        competition: WatchCompetitionSetup,
        index: Int
    ) -> some View {
        let isLast = opponent.id == competition.lastOpponentId
        let subtitle: String = {
            if opponent.inActiveGame { return watchLocalized("watch.playing_now", locale: locale) }
            if isLast { return watchLocalized("watch.last_opponent", locale: locale) }
            if autoTwoWatch && opponent.twoWatchEligible { return watchLocalized("watch.watch_ready", locale: locale) }
            return watchLocalized("watch.one_scorer", locale: locale)
        }()

        return Button {
            store.startMatch(
                competitionId: competition.competitionId,
                opponent: opponent,
                target: target,
                autoTwoWatch: autoTwoWatch
            )
        } label: {
            HStack(spacing: 8) {
                Text(opponent.initials)
                    .font(UchivaFont.heading(11, relativeTo: .caption2))
                    .foregroundStyle(ink)
                    .frame(width: 28, height: 28)
                    .background(avatarPalette[index % avatarPalette.count], in: Circle())

                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 4) {
                        Text(opponent.name)
                            .font(UchivaFont.heading(13, relativeTo: .headline))
                            .foregroundStyle(ink)
                            .lineLimit(1)
                        if opponent.isGuest {
                            Text(watchLocalized("watch.guest", locale: locale))
                                .font(.system(size: 9, weight: .bold))
                                .foregroundStyle(mutedInk)
                                .padding(.horizontal, 5)
                                .padding(.vertical, 1)
                                .background(mutedInk.opacity(0.16), in: Capsule())
                        }
                    }
                    Text(subtitle)
                        .font(.system(size: 10))
                        .foregroundStyle(mutedInk)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                VStack(alignment: .trailing, spacing: 2) {
                    Text(watchLocalized("watch.wins_short \(opponent.wins)", locale: locale))
                        .font(UchivaFont.score(16, relativeTo: .headline))
                        .monospacedDigit()
                        .foregroundStyle(ink)
                    if opponent.inActiveGame {
                        Text(watchLocalized("watch.live_badge", locale: locale))
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(gold)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1)
                            .background(gold.opacity(0.16), in: Capsule())
                    } else if opponent.twoWatchEligible {
                        Text(watchLocalized("watch.two_watch_badge", locale: locale))
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(greenInk)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1)
                            .background(greenFill.opacity(0.18), in: Capsule())
                    }
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(
                opponent.inActiveGame ? Color(uchiva: 0x0E182B) : Color(uchiva: 0x14223D),
                in: RoundedRectangle(cornerRadius: 18, style: .continuous)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(opponent.inActiveGame ? ink.opacity(0.06) : ink.opacity(0.12), lineWidth: 1)
            )
            .opacity(opponent.inActiveGame ? 0.50 : 1.0)
        }
        .buttonStyle(.plain)
        .disabled(opponent.inActiveGame || store.startingMatch)
    }
}
