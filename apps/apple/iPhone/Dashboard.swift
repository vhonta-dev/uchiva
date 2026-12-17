import SwiftUI
import UchivaCore

struct Dashboard: View {
    private enum Page { case competitions, stats, players }
    private enum Route: Hashable {
        case competition(String)
        case game(GameReference, history: Bool)
        case statsGame(StatsGame, opponent: String)
    }

    let session: SessionStore
    let player: Player
    let bridge: PhoneWatchBridge
    @State private var competitions: CompetitionStore
    @State private var directory: Directory
    @State private var path: [Route] = []
    @State private var page = Page.competitions
    @State private var creating = false
    @State private var actingOnInvitation = false
    @Environment(\.scenePhase) private var scenePhase

    init(session: SessionStore, player: Player, bridge: PhoneWatchBridge) {
        self.session = session
        self.player = player
        self.bridge = bridge
        _competitions = State(initialValue: CompetitionStore(session: session, bridge: bridge))
        _directory = State(initialValue: Directory(session: session))
    }

    var body: some View {
        NavigationStack(path: $path) {
            rootPage
                .toolbar { ToolbarItem(placement: .topBarLeading) { menu } }
                .toolbarBackground(Color(uchiva: UchivaTokens.header), for: .navigationBar)
                .toolbarBackground(.visible, for: .navigationBar)
                .toolbarColorScheme(.dark, for: .navigationBar)
                .navigationDestination(for: Route.self, destination: destination)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { invitationNotice }
        .sheet(isPresented: $creating) {
            CreateCompetitionView(directory: directory, store: competitions, playerId: player.id) {
                path = [.competition($0)]
            }
        }
        .task(id: scenePhase) {
            if scenePhase == .active { await competitions.pollInvitations() }
        }
    }

    @ViewBuilder private var rootPage: some View {
        switch page {
        case .competitions:
            CompetitionListView(
                store: competitions,
                pick: { path.append(.competition($0)) },
                create: { creating = true }
            )
        case .stats:
            StatsView(session: session, viewer: player) { path.append(.statsGame($0, opponent: $1)) }
        case .players:
            PlayersView(directory: directory, player: player)
        }
    }

    @ViewBuilder private func destination(_ route: Route) -> some View {
        switch route {
        case .competition(let id):
            CompetitionDetailView(id: id, viewer: player, store: competitions) { path.append(.game($0, history: false)) }
        case let .game(reference, history):
            GameScoreboard(
                reference: reference, historyOnly: history, viewer: player, store: competitions, directory: directory,
                openRematch: { next in
                    guard path.last == route else { return }
                    path[path.count - 1] = .game(next, history: false)
                },
                close: {
                    if path.last == route { _ = path.popLast() }
                }
            )
        case let .statsGame(game, opponent):
            StatsGameView(game: game, viewer: player.displayName, opponent: opponent) {
                path.append(.game(game.game, history: true))
            }
        }
    }

    private var menu: some View {
        Menu {
            Button("Competitions", systemImage: "trophy") { select(.competitions) }
            Button("Stats", systemImage: "chart.bar.xaxis") { select(.stats) }
            Button("Players", systemImage: "person.2") { select(.players) }
            Divider()
            if let deletion = try? session.api.url("/delete-account") { Link("Delete account", destination: deletion) }
            if let privacy = try? session.api.url("/privacy") { Link("Privacy policy", destination: privacy) }
            Button("Sign out", role: .destructive) { Task { await session.signOut() } }
        } label: {
            HStack(spacing: 5) {
                Image("UchivaMark").resizable().scaledToFit().frame(width: 26, height: 26)
                Image(systemName: "line.3.horizontal")
            }
            .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
            .accessibilityLabel("Navigation menu")
        }
        .disabled(session.busy)
    }

    private func select(_ destination: Page) {
        path.removeAll()
        page = destination
    }

    @ViewBuilder private var invitationNotice: some View {
        if let invitation = bridge.handoff ?? competitions.invitations.first {
            VStack(alignment: .leading, spacing: 8) {
                Text(bridge.handoff?.id == invitation.id ? "Open \(invitation.competitionName) from Apple Watch" : "Invitation to \(invitation.competitionName)").font(.headline)
                if let problem = competitions.invitationProblem {
                    Text(problem).font(.footnote).foregroundStyle(.secondary)
                }
                HStack {
                    Button("Open game") { acknowledge(invitation, open: true) }.buttonStyle(.borderedProminent)
                    Button("Dismiss") { acknowledge(invitation, open: false) }
                }
                .disabled(actingOnInvitation)
            }
            .padding()
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(uchiva: UchivaTokens.panel))
            .overlay(alignment: .top) { Divider() }
        } else if let message = session.message {
            Text(message).font(.footnote).padding(10).frame(maxWidth: .infinity)
                .background(Color(uchiva: UchivaTokens.panel))
        }
    }

    private func acknowledge(_ invitation: GameInvitation, open: Bool) {
        Task {
            actingOnInvitation = true
            defer {
                actingOnInvitation = false
                if bridge.handoff?.id == invitation.id { _ = bridge.consumeHandoff() }
            }
            if let game = await competitions.acknowledge(invitation, open: open) {
                path.append(.game(game, history: false))
            }
        }
    }
}
