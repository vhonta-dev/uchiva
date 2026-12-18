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
                    }
                    .multilineTextAlignment(.center)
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
        ScrollView {
            VStack(alignment: .leading, spacing: 9) {
                HStack(spacing: 6) {
                    Image("UchivaMark").resizable().scaledToFit().frame(width: 23, height: 23).accessibilityHidden(true)
                    Text("Uchiva").font(.headline).accessibilityAddTraits(.isHeader)
                }
                if let status = store.status { Text(status).font(.footnote) }
                if let games = store.offers?.activeGames {
                    ForEach(games) { activeGame in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(activeGame.competitionName).font(.caption)
                            Text("vs. \(activeGame.opponentName)").font(.headline)
                            Text("\(activeGame.ownScore) – \(activeGame.opponentScore)").font(.title3.monospacedDigit())
                            Button("Resume game") { store.select(activeGame.game) }
                            if let invitation = store.offers?.invitations.first(where: { $0.game == activeGame.game }) {
                                Button("Open on iPhone") { store.openOnPhone(invitation) }
                            }
                        }
                    }
                } else {
                    if let created = store.offers?.created {
                        Text("Game you started").font(.caption)
                        Button("View game") { store.select(created) }
                    }
                    ForEach(store.offers?.invitations ?? []) { invitation in
                        VStack(alignment: .leading, spacing: 5) {
                            Text(invitation.competitionName).font(.headline)
                            Button("View game") { store.select(invitation.game) }
                            Button("Open on iPhone") { store.openOnPhone(invitation) }
                        }
                    }
                }
                if let pending = store.outbox.points.first?.game ?? store.outbox.management?.game,
                   pending != store.offers?.created,
                   store.offers?.activeGames?.contains(where: { $0.game == pending }) != true,
                   store.offers?.invitations.contains(where: { $0.game == pending }) != true {
                    Button("Resume score change") { store.select(pending) }
                }
                if store.status == nil, store.offers?.created == nil,
                   store.offers?.activeGames?.isEmpty != false, store.offers?.invitations.isEmpty != false,
                   store.outbox.points.isEmpty {
                    Text("Start a game on your phone or the web.").font(.footnote)
                }
                if let feedback = store.feedback { Text(feedback).font(.caption) }
                if store.status != nil { Button("Check connection", action: store.kick) }
                Button(action: store.toggleVictoryHaptics) {
                    LabeledContent("Victory haptics", value: store.victoryHaptics ? "On" : "Off")
                }
            }
            .padding(.horizontal, 10)
        }
        .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
        .background(Color(uchiva: UchivaTokens.header).ignoresSafeArea())
    }
}
