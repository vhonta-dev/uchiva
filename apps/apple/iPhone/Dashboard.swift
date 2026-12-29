import SwiftUI
import UchivaCore

struct Dashboard: View {
    private enum Page: Hashable { case competitions, players, stats }
    private enum Route: Hashable {
        case competition(String)
        case game(GameReference, history: Bool)
        case statsGame(StatsGame, opponent: String)
    }

    let session: SessionStore
    let player: Player
    let bridge: PhoneWatchBridge
    @Binding var deepLinkGame: GameReference?
    @State private var competitions: CompetitionStore
    @State private var directory: Directory
    @State private var competitionsPath: [Route] = []
    @State private var playersPath: [Route] = []
    @State private var statsPath: [Route] = []
    @State private var page = Page.competitions
    @State private var creating = false
    @State private var actingOnInvitation = false
    @Environment(\.scenePhase) private var scenePhase

    init(session: SessionStore, player: Player, bridge: PhoneWatchBridge, deepLinkGame: Binding<GameReference?> = .constant(nil)) {
        self.session = session
        self.player = player
        self.bridge = bridge
        _deepLinkGame = deepLinkGame
        _competitions = State(initialValue: CompetitionStore(session: session, bridge: bridge))
        _directory = State(initialValue: Directory(session: session))
    }

    var body: some View {
        TabView(selection: $page) {
            NavigationStack(path: $competitionsPath) {
                CompetitionListView(store: competitions, directory: directory, pick: { competitionsPath.append(.competition($0)) })
                    .navigationTitle("Competitions")
                    .navigationBarTitleDisplayMode(.large)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { menu }
                        ToolbarItem(placement: .primaryAction) {
                            Button("New competition", systemImage: "plus") { creating = true }
                        }
                    }
                    .navigationDestination(for: Route.self) { route in
                        destination(route, path: $competitionsPath)
                    }
            }
            .tabItem { Label("Competitions", systemImage: "trophy") }
            .tag(Page.competitions)

            NavigationStack(path: $playersPath) {
                PlayersView(directory: directory, player: player)
                    .navigationTitle("Players")
                    .navigationBarTitleDisplayMode(.large)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { menu }
                    }
                    .navigationDestination(for: Route.self) { route in
                        destination(route, path: $playersPath)
                    }
            }
            .tabItem { Label("Players", systemImage: "person.2") }
            .tag(Page.players)

            NavigationStack(path: $statsPath) {
                StatsView(session: session, viewer: player) { statsPath.append(.statsGame($0, opponent: $1)) }
                    .navigationTitle("Stats")
                    .navigationBarTitleDisplayMode(.large)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { menu }
                    }
                    .navigationDestination(for: Route.self) { route in
                        destination(route, path: $statsPath)
                    }
            }
            .tabItem { Label("Stats", systemImage: "chart.bar.xaxis") }
            .tag(Page.stats)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { invitationNotice }
        .sheet(isPresented: $creating) {
            CreateCompetitionView(directory: directory, store: competitions, organizer: player) {
                page = .competitions
                competitionsPath = [.competition($0)]
            }
        }
        .task(id: scenePhase) {
            if scenePhase == .active {
                async let relationships: Void = directory.load()
                await competitions.pollInvitations()
                await relationships
            }
        }
        .task(id: page) {
            if page != .players { await directory.load() }
        }
        .onAppear { openPendingDeepLink() }
        .onChange(of: deepLinkGame) { _, _ in openPendingDeepLink() }
    }

    private func openPendingDeepLink() {
        guard let target = deepLinkGame else { return }
        deepLinkGame = nil
        page = .competitions
        let route = Route.game(target, history: false)
        if competitionsPath.last != route {
            competitionsPath = [.competition(target.competitionId), route]
        }
    }

    @ViewBuilder private func destination(_ route: Route, path: Binding<[Route]>) -> some View {
        switch route {
        case .competition(let id):
            CompetitionDetailView(id: id, viewer: player, store: competitions, directory: directory) {
                path.wrappedValue.append(.game($0, history: false))
            }
        case let .game(reference, history):
            GameScoreboard(
                reference: reference, historyOnly: history, viewer: player, store: competitions, directory: directory,
                openRematch: { next in
                    guard path.wrappedValue.last == route else { return }
                    path.wrappedValue[path.wrappedValue.count - 1] = .game(next, history: false)
                },
                close: {
                    if path.wrappedValue.last == route { _ = path.wrappedValue.popLast() }
                }
            )
        case let .statsGame(game, opponent):
            StatsGameView(game: game, viewer: player.displayName, opponent: opponent) {
                path.wrappedValue.append(.game(game.game, history: true))
            }
        }
    }

    private var menu: some View {
        Menu {
            Text(player.displayName)
            Divider()
            Picker(
                "Live Activities",
                selection: Binding(
                    get: { LiveActivityManager.shared.mode },
                    set: { LiveActivityManager.shared.setMode($0) }
                )
            ) {
                ForEach(LiveActivityMode.allCases) { mode in
                    Text(mode.title).tag(mode)
                }
            }
            Divider()
            if let privacy = try? session.api.url("/privacy") { Link("Privacy policy", destination: privacy) }
            if let deletion = try? session.api.url("/delete-account") { Link("Delete account", destination: deletion) }
            Divider()
            Button("Sign out", role: .destructive) { Task { await session.signOut() } }
        } label: {
            Image(systemName: "person.crop.circle")
                .accessibilityLabel("Account menu")
        }
        .disabled(session.busy)
    }

    @ViewBuilder private var invitationNotice: some View {
        if competitions.courtsideLocked {
            EmptyView()
        } else if let invitation = bridge.handoff ?? competitions.invitations.first {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(bridge.handoff?.id == invitation.id ? "WATCH HANDOFF" : "GAME INVITATION")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(UchivaColor.action)
                    Spacer()
                }
                Text(invitation.competitionName)
                    .font(UchivaFont.subheading(16, relativeTo: .headline))
                    .foregroundStyle(UchivaColor.text)
                if let problem = competitions.invitationProblem {
                    Text(problem).font(.footnote).foregroundStyle(UchivaColor.mutedText)
                }
                HStack(spacing: 10) {
                    Button("Open game") { acknowledge(invitation, open: true) }
                        .uchivaGlassButton(prominent: true)
                        .tint(UchivaColor.action)
                    Button("Dismiss") { acknowledge(invitation, open: false) }
                        .uchivaGlassButton(prominent: false)
                }
                .disabled(actingOnInvitation)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .uchivaGlassCard(cornerRadius: 22)
            .padding(.horizontal, 14)
            .padding(.bottom, 10)
        } else if let message = session.message {
            Text(message)
                .font(.footnote)
                .foregroundStyle(UchivaColor.abandonedFg)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(UchivaColor.abandonedBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .padding(.horizontal, 14)
                .padding(.bottom, 10)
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
                page = .competitions
                competitionsPath.append(.game(game, history: false))
            }
        }
    }
}
