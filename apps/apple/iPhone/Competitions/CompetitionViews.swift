import SwiftUI
import UchivaCore

struct CompetitionListView: View {
    let store: CompetitionStore
    let directory: Directory
    let pick: (String) -> Void
    @Environment(\.locale) private var locale

    var body: some View {
        List {
            if let summaries = store.summaries {
                if summaries.isEmpty {
                    ContentUnavailableView(localized("competitions.empty", locale: locale), systemImage: "trophy")
                }
                let open = summaries.filter(\.isOpen)
                let ended = summaries.filter { !$0.isOpen }
                if !open.isEmpty {
                    Section {
                        ForEach(open) { competition in competitionRow(competition) }
                    }
                }
                if !ended.isEmpty {
                    Section(localized("competitions.past", locale: locale)) {
                        ForEach(ended) { competition in competitionRow(competition) }
                    }
                }
            } else if store.problem == nil {
                ProgressView(localized("competitions.loading", locale: locale))
            }
            if let problem = store.problem {
                Text(problem).foregroundStyle(.secondary)
                Button(localized("common.retry", locale: locale)) { Task { await store.list() } }
            }
        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .task { await store.list() }
        .refreshable { await store.list() }
    }

    private func competitionRow(_ competition: Competition) -> some View {
        Button { pick(competition.id) } label: {
            HStack(spacing: 12) {
                AvatarStack(players: Array(competition.roster.prefix(3)), directory: directory)
                VStack(alignment: .leading, spacing: 3) {
                    Text(competition.name)
                        .font(UchivaFont.subheading(15.5, relativeTo: .headline))
                        .foregroundStyle(UchivaColor.text)
                    Text(competition.roster.map { member in
                        if member.isGuest { return localized("roster.member_guest \(member.displayName)", locale: locale) }
                        if member.isOperator { return localized("roster.member_op_short \(member.displayName)", locale: locale) }
                        return member.displayName
                    }.joined(separator: ", "))
                        .font(.subheadline)
                        .foregroundStyle(UchivaColor.mutedText)
                        .lineLimit(1)
                }
                Spacer(minLength: 6)
                StatusPill(
                    label: localized(competition.isOpen ? "competitions.status.open" : "competitions.status.ended", locale: locale),
                    live: competition.isOpen
                )
                Image(systemName: "chevron.right").font(.caption)
                    .foregroundStyle(UchivaColor.mutedText).accessibilityHidden(true)
            }
        }
        .listRowBackground(UchivaColor.card)
    }
}

struct AvatarStack: View {
    let players: [Player]
    let directory: Directory

    var body: some View {
        HStack(spacing: -8) {
            ForEach(Array(players.enumerated()), id: \.element.id) { index, player in
                PlayerAvatar(player: player, directory: directory, size: 30, tintIndex: index)
                    .overlay(Circle().stroke(UchivaColor.card, lineWidth: 2))
            }
        }
    }
}

struct CreateCompetitionView: View {
    let directory: Directory
    let store: CompetitionStore
    let organizer: Player
    let created: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var name = ""
    @State private var organizerIsOperator = false
    @State private var choices: [String: RosterRole] = [:]
    @State private var deselected: Set<String> = []
    @State private var chosenPlayers: [String: Player] = [:]
    @State private var search = PlayerSearch()
    @State private var frequent: [Player] = []
    @State private var suggestionError: Error?
    @State private var guestDraft = ""
    @State private var guests: [String] = []
    @State private var guestErrorKey: String?
    @State private var strategy = ServeStrategy.alternate

    private var friends: [Player] {
        (directory.relationships ?? []).filter { $0.status == .friends }.map(\.player).sorted(by: byName)
    }

    private func byName(_ first: Player, _ second: Player) -> Bool {
        let order = first.displayName.localizedCaseInsensitiveCompare(second.displayName)
        return order == .orderedSame ? first.id < second.id : order == .orderedAscending
    }

    private func role(for player: Player) -> RosterRole? {
        if player.id == organizer.id { return organizerIsOperator ? .operatorRole : .player }
        if deselected.contains(player.id) { return nil }
        return choices[player.id] ?? (friends.contains { $0.id == player.id } ? .player : nil)
    }

    private var roster: [Player] {
        var seen = Set<String>()
        return ([organizer] + friends + chosenPlayers.values.sorted(by: byName))
            .filter { seen.insert($0.id).inserted }
    }

    private var selectedPlayerIds: [String] {
        roster.filter { role(for: $0) == .player }.map(\.id)
    }

    private var selectedOperatorIds: [String] {
        roster.filter { role(for: $0) == .operatorRole }.map(\.id)
    }

    private var competitorNames: [String] {
        roster.filter { role(for: $0) != nil }.map(\.displayName) + guests
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(localized("create_comp.section.competition", locale: locale)) {
                    TextField(localized("create_comp.name_placeholder", locale: locale), text: $name)
                    if let suggestedName, name != suggestedName {
                        Button(suggestedName) { name = suggestedName }
                    }
                    Picker(localized("create_comp.your_role", locale: locale), selection: $organizerIsOperator) {
                        Text(localized("role.player", locale: locale)).tag(false)
                        Text(localized("role.operator", locale: locale)).tag(true)
                    }
                    .pickerStyle(.segmented)
                    Picker(localized("create_comp.first_serve", locale: locale), selection: $strategy) {
                        ForEach(ServeStrategy.allCases) { Text($0.localizedTitle(locale: locale)).tag($0) }
                    }
                }
                Section(localized("create_comp.section.registered", locale: locale)) {
                    if directory.relationshipProblem != nil {
                        Text(localized("create_comp.friends_unavailable", locale: locale)).foregroundStyle(.secondary)
                    }
                    if suggestionError != nil {
                        Text(localized("create_comp.opponents_unavailable", locale: locale)).foregroundStyle(.secondary)
                    }
                    PlayerSearchField(search: search, directory: directory)
                }
                let friendIds = Set(friends.map(\.id))
                let opponents = frequent.filter { !friendIds.contains($0.id) }
                let suggestedIds = Set((friends + opponents).map(\.id))
                let request = search.request(viewer: directory.session.scope)
                let matches = (try? search.result(for: request)?.get()) ?? []
                let results = matches.filter { !suggestedIds.contains($0.id) }
                let shownIds = Set((friends + opponents + results).map(\.id))
                let selected = chosenPlayers.values.filter { !shownIds.contains($0.id) }.sorted(by: byName)
                rosterSection(localized("create_comp.section.suggested_friends", locale: locale), players: friends)
                rosterSection(localized("create_comp.section.frequent_opponents", locale: locale), players: opponents)
                rosterSection(localized("create_comp.section.selected_players", locale: locale), players: selected)
                rosterSection(localized("create_comp.section.search_results", locale: locale), players: results)
                if !matches.isEmpty && results.isEmpty {
                    Text(localized("create_comp.matching_in_suggestions", locale: locale)).foregroundStyle(.secondary)
                }
                Section(localized("create_comp.section.guests", locale: locale)) {
                    HStack {
                        TextField(localized("create_comp.guest_placeholder", locale: locale), text: $guestDraft)
                        Button(localized("common.add", locale: locale)) { addDraftGuest() }
                            .disabled(guestDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    if let guestErrorKey {
                        Text(localizedKey(guestErrorKey, locale: locale)).font(.caption).foregroundStyle(.red)
                    }
                    ForEach(guests, id: \.self) { guestName in
                        HStack {
                            Text(guestName)
                            Text(localized("role.guest", locale: locale))
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(UchivaColor.mutedText)
                            Spacer()
                            Button(localized("common.remove", locale: locale), role: .destructive) {
                                guests.removeAll { $0 == guestName }
                            }
                            .font(.caption)
                        }
                    }
                }
                if let problem = store.problem { Text(problem).foregroundStyle(.secondary) }
            }
            .navigationTitle(localized("action.new_competition", locale: locale))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(localized("common.cancel", locale: locale)) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(localized("common.create", locale: locale)) {
                        Task {
                            if let competition = await store.create(
                                name,
                                playerIds: selectedPlayerIds,
                                operatorIds: selectedOperatorIds,
                                guests: guests,
                                strategy: strategy
                            ) {
                                dismiss()
                                created(competition.id)
                            }
                        }
                    }
                    .disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || competitorNames.count < 2 || store.working)
                }
            }
            .task { await directory.load() }
            .task {
                do { frequent = try await directory.rosterSuggestions() }
                catch is CancellationError { }
                catch { if !Task.isCancelled { suggestionError = error } }
            }
        }
    }

    private func addDraftGuest() {
        let trimmed = guestDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { guestErrorKey = "create_comp.guest_error.empty"; return }
        guard trimmed.count <= 160 else { guestErrorKey = "create_comp.guest_error.max_length"; return }
        guard !guests.contains(where: { $0.lowercased() == trimmed.lowercased() }) else {
            guestErrorKey = "create_comp.guest_error.duplicate"
            return
        }
        guests.append(trimmed)
        guestDraft = ""
        guestErrorKey = nil
    }

    @ViewBuilder private func rosterSection(_ title: String, players: [Player]) -> some View {
        if !players.isEmpty {
            Section(title) {
                ForEach(players) { player in
                    HStack {
                        Toggle(player.displayName, isOn: Binding(
                            get: { role(for: player) != nil },
                            set: { select(player, role: $0 ? .player : nil) }
                        ))
                        if let role = role(for: player) {
                            Button(localized(role == .operatorRole ? "role.operator" : "role.player", locale: locale)) {
                                select(player, role: role == .operatorRole ? .player : .operatorRole)
                            }
                            .font(.caption.weight(.semibold))
                            .buttonStyle(.bordered)
                        }
                    }
                }
            }
        }
    }

    private func select(_ player: Player, role: RosterRole?) {
        choices[player.id] = role
        if role == nil {
            deselected.insert(player.id)
            chosenPlayers.removeValue(forKey: player.id)
        } else {
            deselected.remove(player.id)
            chosenPlayers[player.id] = player
        }
    }

    private var suggestedName: String? {
        guard competitorNames.count >= 2 else { return nil }
        let date = Date.now.formatted(Date.FormatStyle(date: .abbreviated, time: .omitted).locale(locale))
        if competitorNames.count == 2 {
            return localized("create_comp.suggested_pair \(competitorNames[0]) \(competitorNames[1]) \(date)", locale: locale)
        }
        return localized("create_comp.suggested_group \(competitorNames[0]) \(competitorNames[1]) \(competitorNames.count - 2) \(date)", locale: locale)
    }
}

struct CompetitionDetailView: View {
    let id: String
    let viewer: Player
    let store: CompetitionStore
    let directory: Directory
    let openGame: (GameReference) -> Void

    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.locale) private var locale
    @State private var setup = false
    @State private var end = false
    @State private var newGuestName = ""

    var body: some View {
        List {
            if let competition = store.saved[id] {
                let games = competition.games ?? []
                let active = games.filter { $0.status == .live }
                let onRoster = competition.roster.contains(where: { $0.id == viewer.id })
                let viewerMember = competition.roster.first(where: { $0.id == viewer.id })
                let competitors = competition.roster.filter(\.isCompetitor)
                let hasActiveOperatedForOthers = active.contains(where: {
                    $0.creatorId == viewer.id && !$0.players.contains(where: { $0.id == viewer.id })
                })
                if competition.isOpen && !onRoster {
                    Section {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(localized("comp.detail.watching_courtside", locale: locale))
                                .font(UchivaFont.subheading(15, relativeTo: .headline))
                            Text(localized("comp.detail.join_operator_desc", locale: locale))
                                .font(.footnote)
                                .foregroundStyle(UchivaColor.mutedText)
                            Button(localized("comp.detail.join_operator", locale: locale)) {
                                Task { await store.joinAsOperator(id) }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(UchivaColor.action)
                            .disabled(store.working)
                        }
                        .listRowBackground(UchivaColor.card)
                    }
                }
                if !active.isEmpty {
                    Section(localized("comp.detail.live_games", locale: locale)) {
                        ForEach(active) { game in gameRow(game, competition: competition) }
                    }
                }
                Section {
                    HStack {
                        Text(localized("create_comp.first_serve", locale: locale))
                        Spacer()
                        Text((competition.firstServeStrategy ?? .alternate).localizedTitle(locale: locale))
                            .foregroundStyle(UchivaColor.mutedText)
                    }
                    .listRowBackground(UchivaColor.card)
                    if competition.isOpen && onRoster && competitors.count >= 2 {
                        Button(localized("comp.detail.start_game", locale: locale), systemImage: "plus") { setup = true }
                            .listRowBackground(UchivaColor.card)
                    }
                }
                Section(localized("comp.detail.roster", locale: locale)) {
                    ForEach(Array(competitors.enumerated()), id: \.element.id) { index, player in
                        HStack(spacing: 10) {
                            PlayerAvatar(player: player, directory: directory, size: 32, tintIndex: index)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(player.displayName).foregroundStyle(UchivaColor.text)
                                    if player.isOperator {
                                        Text(localized("role.operator", locale: locale))
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(UchivaColor.action)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(UchivaColor.secondary, in: Capsule())
                                    }
                                    if player.isGuest {
                                        Text(localized("role.guest", locale: locale))
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(UchivaColor.mutedText)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .overlay(Capsule().stroke(UchivaColor.border, style: StrokeStyle(lineWidth: 1, dash: [3])))
                                    }
                                }
                                if player.id == competition.organizer?.id {
                                    Text(localized("role.organizer", locale: locale))
                                        .font(.caption2)
                                        .foregroundStyle(UchivaColor.mutedText)
                                }
                            }
                            Spacer()
                            let wins = competition.games?.filter { $0.status == .finished && $0.winnerId == player.id }.count ?? 0
                            Text(localized("comp.detail.wins \(wins)", locale: locale))
                                .foregroundStyle(UchivaColor.mutedText)
                            if competition.isOpen && player.isOperator && player.id == viewer.id {
                                Button(localized("comp.detail.leave_op", locale: locale)) {
                                    Task { await store.leaveOperator(id) }
                                }
                                .font(.caption.weight(.semibold))
                                .disabled(store.working || hasActiveOperatedForOthers)
                            }
                        }
                        .listRowBackground(UchivaColor.card)
                    }
                    if competition.isOpen && viewerMember?.resolvedRole == .player {
                        HStack {
                            Text(localized("comp.detail.score_for_others_prompt", locale: locale))
                                .font(.footnote)
                                .foregroundStyle(UchivaColor.mutedText)
                            Spacer()
                            Button(localized("comp.detail.enable_operator", locale: locale)) {
                                Task { await store.joinAsOperator(id) }
                            }
                            .font(.caption.weight(.semibold))
                            .buttonStyle(.bordered)
                            .disabled(store.working)
                        }
                        .listRowBackground(UchivaColor.card)
                    }
                    if competition.isOpen && competition.organizer?.id == viewer.id {
                        HStack {
                            TextField(localized("comp.detail.add_guest", locale: locale), text: $newGuestName)
                            Button(localized("common.add", locale: locale)) {
                                let trimmed = newGuestName.trimmingCharacters(in: .whitespacesAndNewlines)
                                guard !trimmed.isEmpty else { return }
                                newGuestName = ""
                                Task { await store.addGuest(id, name: trimmed) }
                            }
                            .disabled(newGuestName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || store.working)
                        }
                        .listRowBackground(UchivaColor.card)
                    }
                }
                Section(localized("comp.detail.game_history", locale: locale)) {
                    ForEach(games.filter { $0.status != .live }) { game in
                        gameRow(game, competition: competition)
                    }
                    if games.allSatisfy({ $0.status == .live }) {
                        Text(localized(games.isEmpty ? "comp.detail.no_games_yet" : "comp.detail.no_finished_games_yet", locale: locale))
                            .foregroundStyle(UchivaColor.mutedText)
                            .listRowBackground(UchivaColor.card)
                    }
                }
                if competition.isOpen, competition.organizer?.id == viewer.id {
                    Section {
                        Button(localized("comp.detail.end_competition", locale: locale), role: .destructive) { end = true }
                            .listRowBackground(UchivaColor.card)
                    }
                }
            } else if store.problem == nil {
                ProgressView(localized("comp.detail.loading", locale: locale))
            }
            if let problem = store.problem {
                Text(problem).font(.callout)
                Button(localized("common.retry", locale: locale)) { Task { await store.refreshForDisplay(id) } }
            }
        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .navigationTitle(store.saved[id]?.name ?? localized("create_comp.section.competition", locale: locale))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let competition = store.saved[id], competition.isOpen,
               competition.roster.contains(where: { $0.id == viewer.id }),
               competition.roster.filter(\.isCompetitor).count >= 2 {
                ToolbarItem(placement: .primaryAction) {
                    Button(localized("comp.detail.start_game", locale: locale), systemImage: "plus") { setup = true }
                }
            }
        }
        .task(id: scenePhase) { if scenePhase == .active { await store.watch(id) } }
        .refreshable { await store.refreshForDisplay(id) }
        .sheet(isPresented: $setup) {
            if let competition = store.saved[id] {
                GameSetup(competition: competition, viewer: viewer, store: store) {
                    setup = false
                    openGame($0)
                }
            }
        }
        .confirmationDialog(
            localized("comp.detail.end_confirm_title", locale: locale),
            isPresented: $end,
            titleVisibility: .visible
        ) {
            Button(localized("comp.detail.end_competition", locale: locale), role: .destructive) {
                Task { await store.end(id) }
            }
        } message: {
            Text(localized("comp.detail.end_confirm_message", locale: locale))
        }
    }

    private func gameRow(_ game: CompetitionGame, competition: Competition) -> some View {
        let rosterPlayers = game.players.compactMap { entry in
            competition.roster.first { $0.id == entry.id }
        }
        let matchup: String = {
            if game.players.count == 2 {
                return localized(
                    "game.matchup \(competition.playerName(game.players[0].id, locale: locale)) \(competition.playerName(game.players[1].id, locale: locale))",
                    locale: locale
                )
            }
            return game.players.map { competition.playerName($0.id, locale: locale) }.joined(separator: " · ")
        }()
        return Button {
            openGame(GameReference(competitionId: id, gameId: game.id))
        } label: {
            HStack(spacing: 12) {
                if !rosterPlayers.isEmpty {
                    AvatarStack(players: rosterPlayers, directory: directory)
                }
                VStack(alignment: .leading, spacing: 5) {
                    Text(matchup)
                        .font(UchivaFont.subheading(15, relativeTo: .headline))
                        .foregroundStyle(UchivaColor.text)
                    HStack(spacing: 6) {
                        StatusPill(label: game.result(in: competition, locale: locale), live: game.status == .live, gameStatus: game.status)
                        if game.isCourtside {
                            Text(localized("comp.detail.courtside_badge", locale: locale))
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(UchivaColor.action)
                        }
                    }
                }
                Spacer()
                Text(game.players.map { String($0.score) }.joined(separator: " – "))
                    .font(UchivaFont.score(26, relativeTo: .title2)).monospacedDigit()
                    .foregroundStyle(UchivaColor.text)
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(UchivaColor.mutedText)
                    .accessibilityHidden(true)
            }
        }
        .listRowBackground(UchivaColor.card)
    }
}

private struct GameSetup: View {
    let competition: Competition
    let viewer: Player
    let store: CompetitionStore
    let started: (GameReference) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var first = ""
    @State private var second = ""
    @State private var target = 11
    @State private var selectedMode: ScoringMode?
    @State private var readyPair: [String]?
    @Environment(\.scenePhase) private var scenePhase

    private var competitors: [Player] { competition.roster.filter(\.isCompetitor) }
    private var viewerIsOperator: Bool { competition.roster.first(where: { $0.id == viewer.id })?.isOperator == true }
    private var viewerInPair: Bool { first == viewer.id || second == viewer.id }
    private var viewerPlayingLive: Bool {
        (competition.games ?? []).contains { $0.status == .live && $0.players.contains(where: { $0.id == viewer.id }) }
    }
    private var involvesGuest: Bool {
        competitors.first(where: { $0.id == first })?.isGuest == true ||
            competitors.first(where: { $0.id == second })?.isGuest == true
    }
    private var twoWatchAllowed: Bool { viewerInPair && !involvesGuest }
    private var preferCourtside: Bool { viewerIsOperator && !viewerInPair && viewerPlayingLive }
    private var availableModes: [ScoringMode] {
        twoWatchAllowed ? [.single, .twoWatch, .courtside] : [.single, .courtside]
    }
    private var scoringMode: ScoringMode {
        let effectiveSelected = (selectedMode == .twoWatch && !twoWatchAllowed) ? nil : selectedMode
        if let effectiveSelected { return effectiveSelected }
        if twoWatchAllowed && readyPair == [first, second] { return .twoWatch }
        if preferCourtside { return .courtside }
        return .single
    }

    private func label(for player: Player) -> String {
        if player.isGuest { return localized("roster.member_guest \(player.displayName)", locale: locale) }
        if player.isOperator { return localized("roster.member_operator \(player.displayName)", locale: locale) }
        return player.displayName
    }

    var body: some View {
        NavigationStack {
            Form {
                if viewerIsOperator {
                    Section {
                        Label(localized("game_setup.operating_banner", locale: locale), systemImage: "person.badge.shield.checkmark")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(UchivaColor.action)
                    }
                }
                if competitors.count > 2 {
                    if viewerIsOperator {
                        Picker(localized("game_setup.player_a", locale: locale), selection: $first) {
                            Text(localized("game_setup.select_player", locale: locale)).tag("")
                            ForEach(competitors.filter { $0.id != second }) { Text(label(for: $0)).tag($0.id) }
                        }
                        Picker(localized("game_setup.player_b", locale: locale), selection: $second) {
                            Text(localized("game_setup.select_player", locale: locale)).tag("")
                            ForEach(competitors.filter { $0.id != first }) { Text(label(for: $0)).tag($0.id) }
                        }
                    } else {
                        HStack {
                            Text(localized("game_setup.you", locale: locale))
                            Spacer()
                            Text(viewer.displayName).foregroundStyle(UchivaColor.mutedText)
                        }
                        Picker(localized("game_setup.opponent", locale: locale), selection: $second) {
                            Text(localized("game_setup.select_player", locale: locale)).tag("")
                            ForEach(competitors.filter { $0.id != viewer.id }) { Text(label(for: $0)).tag($0.id) }
                        }
                    }
                } else if competitors.count == 2 {
                    Text(localized("game.matchup \(label(for: competitors[0])) \(label(for: competitors[1]))", locale: locale))
                }
                Picker(localized("game_setup.play_to", locale: locale), selection: $target) {
                    Text("11").tag(11)
                    Text("21").tag(21)
                }
                .pickerStyle(.segmented)
                Picker(localized("game_setup.scoring", locale: locale), selection: Binding(get: { scoringMode }, set: { selectedMode = $0 })) {
                    ForEach(availableModes) { Text($0.localizedTitle(locale: locale)).tag($0) }
                }
                if scoringMode == .courtside {
                    Text(localized("game_setup.courtside_desc", locale: locale))
                        .font(.footnote)
                        .foregroundStyle(UchivaColor.mutedText)
                } else if !twoWatchAllowed {
                    Text(localized(involvesGuest ? "game_setup.two_watch_no_guest" : "game_setup.two_watch_no_operator", locale: locale))
                        .font(.footnote)
                        .foregroundStyle(UchivaColor.mutedText)
                }
                if let problem = store.problem { Text(problem).foregroundStyle(.secondary) }
            }
            .navigationTitle(localized("game_setup.title", locale: locale))
            .task(id: [first, second, String(twoWatchAllowed), String(describing: scenePhase)]) {
                guard twoWatchAllowed, scenePhase == .active, !first.isEmpty, !second.isEmpty, first != second else { return }
                let pair = [first, second]
                while !Task.isCancelled {
                    let ready = try? await store.client.watchReadiness(competition.id, first: pair[0], second: pair[1])
                    guard !Task.isCancelled, pair == [first, second] else { return }
                    readyPair = ready == true ? pair : nil
                    try? await Task.sleep(for: .seconds(30))
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(localized("common.cancel", locale: locale)) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(localized("common.start", locale: locale)) {
                        Task {
                            if let game = await store.start(competition.id, first: first, second: second, target: target, scoringMode: scoringMode) {
                                started(game)
                            }
                        }
                    }
                    .disabled(first.isEmpty || second.isEmpty || first == second || store.working)
                }
            }
            .onAppear {
                if competitors.count == 2 {
                    if !viewerIsOperator, let me = competitors.first(where: { $0.id == viewer.id }),
                       let opp = competitors.first(where: { $0.id != viewer.id }) {
                        first = me.id
                        second = opp.id
                    } else {
                        first = competitors[0].id
                        second = competitors[1].id
                    }
                } else if !viewerIsOperator, competitors.contains(where: { $0.id == viewer.id }) {
                    first = viewer.id
                }
            }
        }
    }
}

struct StatusPill: View {
    let label: String
    let live: Bool
    var gameStatus: CompetitionGame.Status? = nil

    private var colors: (foreground: Color, background: Color) {
        switch gameStatus {
        case .live: (UchivaColor.liveFg, UchivaColor.liveBg)
        case .finished: (UchivaColor.finishedFg, UchivaColor.finishedBg)
        case .abandoned: (UchivaColor.abandonedFg, UchivaColor.abandonedBg)
        case nil: live ? (UchivaColor.openFg, UchivaColor.openBg) : (UchivaColor.endedFg, UchivaColor.endedBg)
        }
    }

    private var showDot: Bool {
        gameStatus == .live || (gameStatus == nil && live)
    }

    var body: some View {
        HStack(spacing: 5) {
            if showDot {
                Circle().fill(colors.foreground).frame(width: 6, height: 6)
            }
            Text(label)
                .font(.caption.weight(.semibold))
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .foregroundStyle(colors.foreground)
        .background(colors.background, in: Capsule())
    }
}
