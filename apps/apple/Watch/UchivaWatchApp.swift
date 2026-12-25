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
                    .background(Color(uchiva: UchivaTokens.Dark.panel).ignoresSafeArea())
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
            List {
                if let status = store.status {
                    Text(status)
                        .font(.footnote)
                        .foregroundStyle(Color(uchiva: UchivaTokens.Dark.mutedText))
                }
                if let games = store.offers?.activeGames, !games.isEmpty {
                    ForEach(games) { activeGame in
                        Section(activeGame.competitionName) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("vs. \(activeGame.opponentName)")
                                    .font(UchivaFont.subheading(15, relativeTo: .headline))
                                Text("\(activeGame.ownScore) – \(activeGame.opponentScore)")
                                    .font(UchivaFont.score(28, relativeTo: .title2)).monospacedDigit()
                            }
                            .padding(.vertical, 2)
                            Button("Resume game") { store.select(activeGame.game) }
                                .watchGlassButton(prominent: true)
                                .tint(Color(uchiva: UchivaTokens.Dark.action))
                            if let invitation = store.offers?.invitations.first(where: { $0.game == activeGame.game }) {
                                Button("Open on iPhone") { store.openOnPhone(invitation) }
                                    .watchGlassButton(prominent: false)
                            }
                        }
                    }
                } else {
                    if let created = store.offers?.created {
                        Section("Game you started") {
                            Button("View game") { store.select(created) }
                                .watchGlassButton(prominent: true)
                                .tint(Color(uchiva: UchivaTokens.Dark.action))
                        }
                    }
                    ForEach(store.offers?.invitations ?? []) { invitation in
                        Section(invitation.competitionName) {
                            Button("View game") { store.select(invitation.game) }
                                .watchGlassButton(prominent: true)
                                .tint(Color(uchiva: UchivaTokens.Dark.action))
                            Button("Open on iPhone") { store.openOnPhone(invitation) }
                                .watchGlassButton(prominent: false)
                        }
                    }
                }
                if let pending = store.outbox.points.first?.game ?? store.outbox.management?.game,
                   pending != store.offers?.created,
                   store.offers?.activeGames?.contains(where: { $0.game == pending }) != true,
                   store.offers?.invitations.contains(where: { $0.game == pending }) != true {
                    Button("Resume score change") { store.select(pending) }
                        .watchGlassButton(prominent: true)
                        .tint(Color(uchiva: UchivaTokens.Dark.action))
                }
                if store.status == nil, store.offers?.created == nil,
                   store.offers?.activeGames?.isEmpty != false, store.offers?.invitations.isEmpty != false,
                   store.outbox.points.isEmpty {
                    Text("Start a game on your phone or the web.")
                        .font(.footnote)
                        .foregroundStyle(Color(uchiva: UchivaTokens.Dark.mutedText))
                }
                if let feedback = store.feedback {
                    Text(feedback).font(.caption)
                }
                if store.status != nil {
                    Button("Check connection", action: store.kick)
                        .watchGlassButton(prominent: false)
                }
                Section {
                    Button(action: store.toggleVictoryHaptics) {
                        LabeledContent("Victory haptics", value: store.victoryHaptics ? "On" : "Off")
                    }
                }
            }
            .navigationTitle("Uchiva")
            .containerBackground(
                Color(uchiva: UchivaTokens.Dark.panel).gradient,
                for: .navigation
            )
        }
    }
}
