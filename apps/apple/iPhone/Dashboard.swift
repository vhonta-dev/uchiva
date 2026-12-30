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
    let localeStore: LocaleStore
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
    @Environment(\.locale) private var locale

    init(
        session: SessionStore,
        player: Player,
        bridge: PhoneWatchBridge,
        localeStore: LocaleStore = .shared,
        deepLinkGame: Binding<GameReference?> = .constant(nil)
    ) {
        self.session = session
        self.player = player
        self.bridge = bridge
        self.localeStore = localeStore
        _deepLinkGame = deepLinkGame
        _competitions = State(initialValue: CompetitionStore(session: session, bridge: bridge))
        _directory = State(initialValue: Directory(session: session))
    }

    var body: some View {
        TabView(selection: $page) {
            NavigationStack(path: $competitionsPath) {
                CompetitionListView(store: competitions, directory: directory, pick: { competitionsPath.append(.competition($0)) })
                    .navigationTitle(localized("tab.competitions", locale: locale))
                    .navigationBarTitleDisplayMode(.large)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { menu }
                        ToolbarItem(placement: .primaryAction) {
                            Button(localized("action.new_competition", locale: locale), systemImage: "plus") {
                                creating = true
                            }
                        }
                    }
                    .navigationDestination(for: Route.self) { route in
                        destination(route, path: $competitionsPath)
                    }
            }
            .tabItem { Label(localized("tab.competitions", locale: locale), systemImage: "trophy") }
            .tag(Page.competitions)

            NavigationStack(path: $playersPath) {
                PlayersView(directory: directory, player: player)
                    .navigationTitle(localized("tab.players", locale: locale))
                    .navigationBarTitleDisplayMode(.large)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { menu }
                    }
                    .navigationDestination(for: Route.self) { route in
                        destination(route, path: $playersPath)
                    }
            }
            .tabItem { Label(localized("tab.players", locale: locale), systemImage: "person.2") }
            .tag(Page.players)

            NavigationStack(path: $statsPath) {
                StatsView(session: session, viewer: player) { statsPath.append(.statsGame($0, opponent: $1)) }
                    .navigationTitle(localized("tab.stats", locale: locale))
                    .navigationBarTitleDisplayMode(.large)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { menu }
                    }
                    .navigationDestination(for: Route.self) { route in
                        destination(route, path: $statsPath)
                    }
            }
            .tabItem { Label(localized("tab.stats", locale: locale), systemImage: "chart.bar.xaxis") }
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
            Menu {
                LanguageMenuOptions(localeStore: localeStore)
            } label: {
                Text("\(localeStore.currentFlag) \(localized("language.title", locale: locale))")
            }
            Picker(
                localized("menu.live_activities", locale: locale),
                selection: Binding(
                    get: { LiveActivityManager.shared.mode },
                    set: { LiveActivityManager.shared.setMode($0) }
                )
            ) {
                ForEach(LiveActivityMode.allCases) { mode in
                    Text(mode.localizedTitle(locale: locale)).tag(mode)
                }
            }
            Divider()
            if let privacy = try? session.api.url("/privacy") {
                Link(localized("link.privacy", locale: locale), destination: privacy)
            }
            if let deletion = try? session.api.url("/delete-account") {
                Link(localized("link.delete_account", locale: locale), destination: deletion)
            }
            Divider()
            Button(localized("menu.sign_out", locale: locale), role: .destructive) {
                Task { await session.signOut() }
            }
        } label: {
            Image(systemName: "person.crop.circle")
                .accessibilityLabel(localized("menu.account_a11y", locale: locale))
        }
        .disabled(session.busy)
    }

    @ViewBuilder private var invitationNotice: some View {
        if competitions.courtsideLocked {
            EmptyView()
        } else if let invitation = bridge.handoff ?? competitions.invitations.first {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(localized(
                        bridge.handoff?.id == invitation.id ? "notice.watch_handoff" : "notice.game_invitation",
                        locale: locale
                    ))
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
                    Button(localized("action.open_game", locale: locale)) { acknowledge(invitation, open: true) }
                        .uchivaGlassButton(prominent: true)
                        .tint(UchivaColor.action)
                    Button(localized("common.dismiss", locale: locale)) { acknowledge(invitation, open: false) }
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
