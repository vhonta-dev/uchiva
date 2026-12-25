import SwiftUI
import UchivaCore

@main
struct UchivaWatchApp: App {
    @State private var store = WatchStore()

    var body: some Scene {
        WindowGroup {
            WatchRoot(store: store)
        }
    }
}

private struct WatchRoot: View {
    let store: WatchStore
    @Environment(\.scenePhase) private var phase
    @Environment(\.isLuminanceReduced) private var dimmed

    private var interactive: Bool { phase == .active && !dimmed }
    private let ink = Color(uchiva: UchivaTokens.Dark.text)
    private let mutedInk = Color(uchiva: UchivaTokens.Dark.mutedText)
    private let action = Color(uchiva: UchivaTokens.Dark.action)
    private let rose = Color(uchiva: UchivaTokens.rose)
    private let gold = Color(uchiva: UchivaTokens.Dark.liveText)
    private let canvasDark = Color(uchiva: 0x060A14)
    private let linkedGreen = Color(uchiva: 0x34D399)

    private var hasActiveContent: Bool {
        let hasActiveGames = store.offers?.activeGames?.isEmpty == false
        let hasCreated = store.offers?.created != nil
        let hasInvites = store.offers?.invitations.isEmpty == false
        let hasPending = store.outbox.points.first?.game != nil || store.outbox.management?.game != nil
        return hasActiveGames || hasCreated || hasInvites || hasPending
    }

    var body: some View {
        Group {
            if let selected = store.selected {
                if let snapshot = store.snapshot {
                    WatchGameView(store: store, snapshot: snapshot, interactive: interactive).id(selected)
                } else {
                    VStack(spacing: 10) {
                        if let status = store.status { Text(status).font(.footnote) }
                        else { ProgressView("Loading score") }
                        Button("Games", action: store.leave)
                            .watchGlassButton(prominent: false)
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(canvasDark.ignoresSafeArea())
                }
            } else {
                offers
            }
        }
        .task(id: interactive) {
            if interactive { await store.run() }
            else { store.deactivate() }
        }
    }

    private var offers: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    if let games = store.offers?.activeGames, !games.isEmpty {
                        ForEach(Array(games.enumerated()), id: \.element.id) { index, activeGame in
                            activeGameHeroCard(activeGame, primary: index == 0)
                        }
                    } else if hasActiveContent {
                        legacyOffersContent
                    } else {
                        courtsideReadyHero
                    }

                    if let pending = store.outbox.points.first?.game ?? store.outbox.management?.game,
                       pending != store.offers?.created,
                       store.offers?.activeGames?.contains(where: { $0.game == pending }) != true,
                       store.offers?.invitations.contains(where: { $0.game == pending }) != true {
                        Button("Resume score change") { store.select(pending) }
                            .watchGlassButton(prominent: true)
                            .tint(action)
                    }

                    if let feedback = store.feedback {
                        Text(feedback)
                            .font(.caption)
                            .foregroundStyle(mutedInk)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 6)
                    }

                    // Settings & connection utility tucked cleanly below the fold
                    VStack(spacing: 8) {
                        if store.status != nil {
                            Button("Check connection", action: store.kick)
                                .watchGlassButton(prominent: false)
                        }
                        Button(action: store.toggleVictoryHaptics) {
                            HStack {
                                Text("Victory haptics")
                                    .font(.footnote.weight(.semibold))
                                Spacer()
                                Text(store.victoryHaptics ? "On" : "Off")
                                    .font(.footnote)
                                    .foregroundStyle(store.victoryHaptics ? rose : mutedInk)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 10)
                            .background(Color(uchiva: 0x162440), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.top, hasActiveContent ? 4 : 14)
                }
                .padding(.horizontal, 10)
                .padding(.bottom, 12)
            }
            .foregroundStyle(ink)
            .background {
                RadialGradient(
                    colors: [
                        action.opacity(hasActiveContent ? 0.34 : 0.26),
                        Color(uchiva: 0x0C162B),
                        canvasDark,
                    ],
                    center: UnitPoint(x: 0.5, y: 0.14),
                    startRadius: 8,
                    endRadius: 165
                )
                .ignoresSafeArea()
            }
        }
    }

    private var courtsideReadyHero: some View {
        VStack(spacing: 8) {
            ZStack {
                ReadyPulseRing()
                    .frame(width: 64, height: 64)
                Image("UchivaMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 44, height: 44)
                    .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
            }
            .padding(.top, 10)

            Text("Ready to play")
                .font(UchivaFont.heading(18, relativeTo: .title3))
                .foregroundStyle(ink)
                .multilineTextAlignment(.center)

            Text("Start a match on iPhone or Web")
                .font(.caption)
                .foregroundStyle(mutedInk)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 6) {
                Circle()
                    .fill(store.status == nil ? linkedGreen : gold)
                    .frame(width: 6, height: 6)
                Text(store.status ?? "iPhone linked")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(store.status == nil ? Color(uchiva: 0x6EE7B7) : gold)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 11)
            .padding(.vertical, 6)
            .background(
                (store.status == nil ? linkedGreen : gold).opacity(0.14),
                in: RoundedRectangle(cornerRadius: 14, style: .continuous)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke((store.status == nil ? linkedGreen : gold).opacity(0.38), lineWidth: 1)
            )
            .padding(.top, 4)
        }
        .frame(maxWidth: .infinity)
        .padding(.bottom, 4)
    }

    private func activeGameHeroCard(_ activeGame: WatchActiveGame, primary: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 5) {
                Circle()
                    .fill(activeGame.isOperator ? rose : gold)
                    .frame(width: 6, height: 6)
                Text(activeGame.isOperator ? "OPERATING" : "LIVE MATCH")
                    .font(.system(size: 10, weight: .bold))
                    .tracking(0.5)
                    .foregroundStyle(activeGame.isOperator ? rose : gold)
            }

            Text(activeGame.displayTitle)
                .font(UchivaFont.heading(16, relativeTo: .headline))
                .foregroundStyle(ink)
                .lineLimit(1)

            Text(activeGame.competitionName)
                .font(.caption2)
                .foregroundStyle(mutedInk)
                .lineLimit(1)

            Text("\(activeGame.displayFirstScore) – \(activeGame.displaySecondScore)")
                .font(UchivaFont.score(primary ? 52 : 40, relativeTo: .largeTitle))
                .monospacedDigit()
                .foregroundStyle(ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .padding(.vertical, 2)

            Button("Resume game") { store.select(activeGame.game) }
                .watchGlassButton(prominent: true)
                .tint(action)

            if let invitation = store.offers?.invitations.first(where: { $0.game == activeGame.game }) {
                Button("Open on iPhone") { store.openOnPhone(invitation) }
                    .watchGlassButton(prominent: false)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(Color(uchiva: 0x121E36).opacity(0.92), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(primary ? rose.opacity(0.45) : ink.opacity(0.12), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var legacyOffersContent: some View {
        if let status = store.status {
            Text(status)
                .font(.footnote)
                .foregroundStyle(mutedInk)
                .multilineTextAlignment(.center)
        }
        if let created = store.offers?.created {
            VStack(spacing: 8) {
                Text("Game you started")
                    .font(UchivaFont.subheading(14, relativeTo: .headline))
                Button("View game") { store.select(created) }
                    .watchGlassButton(prominent: true)
                    .tint(action)
            }
            .padding(12)
            .frame(maxWidth: .infinity)
            .background(Color(uchiva: 0x121E36), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        ForEach(store.offers?.invitations ?? []) { invitation in
            VStack(spacing: 8) {
                Text(invitation.competitionName)
                    .font(UchivaFont.subheading(14, relativeTo: .headline))
                    .multilineTextAlignment(.center)
                Button("View game") { store.select(invitation.game) }
                    .watchGlassButton(prominent: true)
                    .tint(action)
                Button("Open on iPhone") { store.openOnPhone(invitation) }
                    .watchGlassButton(prominent: false)
            }
            .padding(12)
            .frame(maxWidth: .infinity)
            .background(Color(uchiva: 0x121E36), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }
}
