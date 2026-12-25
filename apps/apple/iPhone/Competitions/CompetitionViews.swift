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
                    Text(competition.roster.map(\.displayName).joined(separator: ", "))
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
    let playerId: String
    let created: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var roster: Set<String> = []
    @State private var strategy = ServeStrategy.alternate
    @State private var appliedSuggestions = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Competition") {
                    TextField("Competition name", text: $name)
                    if let suggestedName, name != suggestedName {
                        Button(suggestedName) { name = suggestedName }
                    }
                    Picker("First serve", selection: $strategy) {
                        ForEach(ServeStrategy.allCases) { Text($0.title).tag($0) }
                    }
                }
                Section("Roster") {
                    if let players = directory.players {
                        ForEach(players.filter { $0.id != playerId }) { player in
                            Toggle(player.displayName, isOn: Binding(
                                get: { roster.contains(player.id) },
                                set: { selected in
                                    if selected { roster.insert(player.id) }
                                    else { roster.remove(player.id) }
                                }
                            ))
                        }
                    } else if let problem = directory.problem {
                        Text(problem)
                        Button("Retry") { Task { await loadPlayers() } }
                    } else {
                        ProgressView("Loading roster")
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
                            if let competition = await store.create(name, roster: roster.union([playerId]), strategy: strategy) {
                                dismiss()
                                created(competition.id)
                            }
                        }
                    }
                    .disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || roster.isEmpty || store.working)
                }
            }
            .task { await loadPlayers() }
        }
    }

    private func loadPlayers() async {
        await directory.load()
        if !appliedSuggestions, directory.players != nil {
            appliedSuggestions = true
            roster.formUnion(directory.friends.subtracting([playerId]))
        }
    }

    private var suggestedName: String? {
        guard roster.count == 1, let opponent = directory.players?.first(where: { roster.contains($0.id) }),
              let viewer = directory.session.player else { return nil }
        return "\(viewer.displayName) vs \(opponent.displayName)"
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

    var body: some View {
        List {
            if let competition = store.saved[id] {
                let games = competition.games ?? []
                let active = games.filter { $0.status == .live }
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
                    if competition.isOpen {
                        Button("Start game", systemImage: "plus") { setup = true }
                            .listRowBackground(UchivaColor.card)
                    }
                }
                Section("Roster") {
                    ForEach(Array(competition.roster.enumerated()), id: \.element.id) { index, player in
                        HStack(spacing: 10) {
                            PlayerAvatar(player: player, directory: directory, size: 32, tintIndex: index)
                            Text(player.displayName).foregroundStyle(UchivaColor.text)
                            Spacer()
                            let wins = competition.games?.filter { $0.status == .finished && $0.winnerId == player.id }.count ?? 0
                            Text(wins == 1 ? "1 win" : "\(wins) wins").foregroundStyle(UchivaColor.mutedText)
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
            if let competition = store.saved[id], competition.isOpen {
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
                    StatusPill(label: game.result(in: competition), live: game.status == .live, gameStatus: game.status)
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

    private var scoringMode: ScoringMode { selectedMode ?? (readyPair == [first, second] ? .twoWatch : .single) }

    var body: some View {
        NavigationStack {
            Form {
                if competition.roster.count > 2 {
                    Picker("First player", selection: $first) {
                        Text("Select a player").tag("")
                        ForEach(competition.roster.filter { $0.id != second }) { Text($0.displayName).tag($0.id) }
                    }
                    Picker("Second player", selection: $second) {
                        Text("Select a player").tag("")
                        ForEach(competition.roster.filter { $0.id != first }) { Text($0.displayName).tag($0.id) }
                    }
                } else {
                    Text(competition.roster.map(\.displayName).joined(separator: " vs "))
                }
                Picker("Play to", selection: $target) {
                    Text("11").tag(11)
                    Text("21").tag(21)
                }
                .pickerStyle(.segmented)
                Picker("Scoring", selection: Binding(get: { scoringMode }, set: { selectedMode = $0 })) {
                    ForEach(ScoringMode.allCases) { Text($0.title).tag($0) }
                }
                if let problem = store.problem { Text(problem).foregroundStyle(.secondary) }
            }
            .navigationTitle("Set up game")
            .task(id: [first, second, String(describing: scenePhase)]) {
                guard scenePhase == .active, !first.isEmpty, !second.isEmpty, first != second else { return }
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
                if competition.roster.count == 2 {
                    first = competition.roster[0].id
                    second = competition.roster[1].id
                } else if competition.roster.contains(where: { $0.id == viewer.id }) {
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
