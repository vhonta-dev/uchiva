import SwiftUI
import UchivaCore

struct CompetitionListView: View {
    let store: CompetitionStore
    let directory: Directory
    let pick: (String) -> Void

    var body: some View {
        List {
            if let summaries = store.summaries {
                if summaries.isEmpty {
                    ContentUnavailableView("No competitions", systemImage: "trophy")
                }
                let open = summaries.filter(\.isOpen)
                let ended = summaries.filter { !$0.isOpen }
                if !open.isEmpty {
                    Section {
                        ForEach(open) { competition in competitionRow(competition) }
                    }
                }
                if !ended.isEmpty {
                    Section("Past competitions") {
                        ForEach(ended) { competition in competitionRow(competition) }
                    }
                }
            } else if store.problem == nil {
                ProgressView("Loading competitions")
            }
            if let problem = store.problem {
                Text(problem).foregroundStyle(.secondary)
                Button("Retry") { Task { await store.list() } }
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
                        if member.isGuest { return "\(member.displayName) (Guest)" }
                        if member.isOperator { return "\(member.displayName) (Op)" }
                        return member.displayName
                    }.joined(separator: ", "))
                        .font(.subheadline)
                        .foregroundStyle(UchivaColor.mutedText)
                        .lineLimit(1)
                }
                Spacer(minLength: 6)
                StatusPill(label: competition.isOpen ? "Open" : "Ended", live: competition.isOpen)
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
    @State private var name = ""
    @State private var organizerIsOperator = false
    @State private var choices: [String: RosterRole] = [:]
    @State private var deselected: Set<String> = []
    @State private var chosenPlayers: [String: Player] = [:]
    @State private var search = PlayerSearch()
    @State private var frequent: [Player] = []
    @State private var suggestionProblem: String?
    @State private var guestDraft = ""
    @State private var guests: [String] = []
    @State private var guestError: String?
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
                Section("Competition") {
                    TextField("Competition name", text: $name)
                    if let suggestedName, name != suggestedName {
                        Button(suggestedName) { name = suggestedName }
                    }
                    Picker("Your role", selection: $organizerIsOperator) {
                        Text("Player").tag(false)
                        Text("Operator").tag(true)
                    }
                    .pickerStyle(.segmented)
                    Picker("First serve", selection: $strategy) {
                        ForEach(ServeStrategy.allCases) { Text($0.title).tag($0) }
                    }
                }
                Section("Registered members") {
                    if directory.relationshipProblem != nil {
                        Text("Friend suggestions are unavailable.").foregroundStyle(.secondary)
                    }
                    if suggestionProblem != nil {
                        Text("Frequent opponents are unavailable.").foregroundStyle(.secondary)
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
                rosterSection("Suggested friends", players: friends)
                rosterSection("Frequent opponents", players: opponents)
                rosterSection("Selected players", players: selected)
                rosterSection("Search results", players: results)
                if !matches.isEmpty && results.isEmpty {
                    Text("Matching players are in your suggestions.").foregroundStyle(.secondary)
                }
                Section("Guests") {
                    HStack {
                        TextField("Guest display name", text: $guestDraft)
                        Button("Add") { addDraftGuest() }
                            .disabled(guestDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    if let guestError {
                        Text(guestError).font(.caption).foregroundStyle(.red)
                    }
                    ForEach(guests, id: \.self) { guestName in
                        HStack {
                            Text(guestName)
                            Text("Guest")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(UchivaColor.mutedText)
                            Spacer()
                            Button("Remove", role: .destructive) {
                                guests.removeAll { $0 == guestName }
                            }
                            .font(.caption)
                        }
                    }
                }
                if let problem = store.problem { Text(problem).foregroundStyle(.secondary) }
            }
            .navigationTitle("New competition")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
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
                catch { if !Task.isCancelled { suggestionProblem = error.localizedDescription } }
            }
        }
    }

    private func addDraftGuest() {
        let trimmed = guestDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { guestError = "Enter a guest display name."; return }
        guard trimmed.count <= 160 else { guestError = "Up to 160 characters."; return }
        guard !guests.contains(where: { $0.lowercased() == trimmed.lowercased() }) else {
            guestError = "Guest already added."
            return
        }
        guests.append(trimmed)
        guestDraft = ""
        guestError = nil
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
                            Button(role == .operatorRole ? "Operator" : "Player") {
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
        let date = Date.now.formatted(date: .abbreviated, time: .omitted)
        let matchup = competitorNames.count == 2
            ? "\(competitorNames[0]) vs \(competitorNames[1])"
            : "\(competitorNames[0]), \(competitorNames[1]) +\(competitorNames.count - 2)"
        return "\(matchup) · \(date)"
    }
}

struct CompetitionDetailView: View {
    let id: String
    let viewer: Player
    let store: CompetitionStore
    let directory: Directory
    let openGame: (GameReference) -> Void

    @Environment(\.scenePhase) private var scenePhase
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
                            Text("Watching courtside?")
                                .font(UchivaFont.subheading(15, relativeTo: .headline))
                            Text("Join the roster as an operator to start and score matches.")
                                .font(.footnote)
                                .foregroundStyle(UchivaColor.mutedText)
                            Button("Join as operator") {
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
                    Section("Live games") {
                        ForEach(active) { game in gameRow(game, competition: competition) }
                    }
                }
                Section {
                    HStack {
                        Text("First serve")
                        Spacer()
                        Text((competition.firstServeStrategy ?? .alternate).title).foregroundStyle(UchivaColor.mutedText)
                    }
                    .listRowBackground(UchivaColor.card)
                    if competition.isOpen && onRoster && competitors.count >= 2 {
                        Button("Start game", systemImage: "plus") { setup = true }
                            .listRowBackground(UchivaColor.card)
                    }
                }
                Section("Roster") {
                    ForEach(Array(competitors.enumerated()), id: \.element.id) { index, player in
                        HStack(spacing: 10) {
                            PlayerAvatar(player: player, directory: directory, size: 32, tintIndex: index)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(player.displayName).foregroundStyle(UchivaColor.text)
                                    if player.isOperator {
                                        Text("Operator")
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(UchivaColor.action)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(UchivaColor.secondary, in: Capsule())
                                    }
                                    if player.isGuest {
                                        Text("Guest")
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(UchivaColor.mutedText)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .overlay(Capsule().stroke(UchivaColor.border, style: StrokeStyle(lineWidth: 1, dash: [3])))
                                    }
                                }
                                if player.id == competition.organizer?.id {
                                    Text("Organizer").font(.caption2).foregroundStyle(UchivaColor.mutedText)
                                }
                            }
                            Spacer()
                            let wins = competition.games?.filter { $0.status == .finished && $0.winnerId == player.id }.count ?? 0
                            Text(wins == 1 ? "1 win" : "\(wins) wins").foregroundStyle(UchivaColor.mutedText)
                            if competition.isOpen && player.isOperator && player.id == viewer.id {
                                Button("Leave op") {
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
                            Text("Score games for other players too?")
                                .font(.footnote)
                                .foregroundStyle(UchivaColor.mutedText)
                            Spacer()
                            Button("Enable operator") {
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
                            TextField("Add guest", text: $newGuestName)
                            Button("Add") {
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
                Section("Game history") {
                    ForEach(games.filter { $0.status != .live }) { game in
                        gameRow(game, competition: competition)
                    }
                    if games.allSatisfy({ $0.status == .live }) {
                        Text(games.isEmpty ? "No games yet" : "No finished or abandoned games yet")
                            .foregroundStyle(UchivaColor.mutedText)
                            .listRowBackground(UchivaColor.card)
                    }
                }
                if competition.isOpen, competition.organizer?.id == viewer.id {
                    Section {
                        Button("End competition", role: .destructive) { end = true }
                            .listRowBackground(UchivaColor.card)
                    }
                }
            } else if store.problem == nil {
                ProgressView("Loading competition")
            }
            if let problem = store.problem {
                Text(problem).font(.callout)
                Button("Retry") { Task { await store.refreshForDisplay(id) } }
            }
        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .navigationTitle(store.saved[id]?.name ?? "Competition")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let competition = store.saved[id], competition.isOpen,
               competition.roster.contains(where: { $0.id == viewer.id }),
               competition.roster.filter(\.isCompetitor).count >= 2 {
                ToolbarItem(placement: .primaryAction) {
                    Button("Start game", systemImage: "plus") { setup = true }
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
        .confirmationDialog("End this competition?", isPresented: $end, titleVisibility: .visible) {
            Button("End competition", role: .destructive) { Task { await store.end(id) } }
        } message: {
            Text("Unfinished games will be marked abandoned. Their scores will be saved.")
        }
    }

    private func gameRow(_ game: CompetitionGame, competition: Competition) -> some View {
        let rosterPlayers = game.players.compactMap { entry in
            competition.roster.first { $0.id == entry.id }
        }
        return Button {
            openGame(GameReference(competitionId: id, gameId: game.id))
        } label: {
            HStack(spacing: 12) {
                if !rosterPlayers.isEmpty {
                    AvatarStack(players: rosterPlayers, directory: directory)
                }
                VStack(alignment: .leading, spacing: 5) {
                    Text(game.players.map { competition.playerName($0.id) }.joined(separator: " vs "))
                        .font(UchivaFont.subheading(15, relativeTo: .headline))
                        .foregroundStyle(UchivaColor.text)
                    HStack(spacing: 6) {
                        StatusPill(label: game.result(in: competition), live: game.status == .live, gameStatus: game.status)
                        if game.isCourtside {
                            Text("Courtside")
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
        if player.isGuest { return "\(player.displayName) (Guest)" }
        if player.isOperator { return "\(player.displayName) (Operator)" }
        return player.displayName
    }

    var body: some View {
        NavigationStack {
            Form {
                if viewerIsOperator {
                    Section {
                        Label("Operating match · You will keep score", systemImage: "person.badge.shield.checkmark")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(UchivaColor.action)
                    }
                }
                if competitors.count > 2 {
                    if viewerIsOperator {
                        Picker("Player A", selection: $first) {
                            Text("Select a player").tag("")
                            ForEach(competitors.filter { $0.id != second }) { Text(label(for: $0)).tag($0.id) }
                        }
                        Picker("Player B", selection: $second) {
                            Text("Select a player").tag("")
                            ForEach(competitors.filter { $0.id != first }) { Text(label(for: $0)).tag($0.id) }
                        }
                    } else {
                        HStack {
                            Text("You")
                            Spacer()
                            Text(viewer.displayName).foregroundStyle(UchivaColor.mutedText)
                        }
                        Picker("Opponent", selection: $second) {
                            Text("Select a player").tag("")
                            ForEach(competitors.filter { $0.id != viewer.id }) { Text(label(for: $0)).tag($0.id) }
                        }
                    }
                } else {
                    Text(competitors.map(label(for:)).joined(separator: " vs "))
                }
                Picker("Play to", selection: $target) {
                    Text("11").tag(11)
                    Text("21").tag(21)
                }
                .pickerStyle(.segmented)
                Picker("Scoring", selection: Binding(get: { scoringMode }, set: { selectedMode = $0 })) {
                    ForEach(availableModes) { Text($0.title).tag($0) }
                }
                if scoringMode == .courtside {
                    Text("Full-screen split scoreboard on this device; stays off your watch.")
                        .font(.footnote)
                        .foregroundStyle(UchivaColor.mutedText)
                } else if !twoWatchAllowed {
                    Text(involvesGuest ? "Two-watch scoring is unavailable for guest players." : "Two-watch scoring is unavailable when operating for other players.")
                        .font(.footnote)
                        .foregroundStyle(UchivaColor.mutedText)
                }
                if let problem = store.problem { Text(problem).foregroundStyle(.secondary) }
            }
            .navigationTitle("Set up game")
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
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Start") {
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
