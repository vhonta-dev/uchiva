import Charts
import SwiftUI
import UchivaCore

struct GameScoreboard: View {
    let reference: GameReference
    let historyOnly: Bool
    let viewer: Player
    let store: CompetitionStore
    let directory: Directory
    let openRematch: (GameReference) -> Void
    let close: () -> Void

    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var enteredAtRevision: Int?
    @State private var history: RallyHistory?
    @State private var historyError: String?
    @State private var confirmAbandon = false
    @State private var takeoverNoticeVersion: Int?
    @State private var showRallies = false
    @ScaledMetric(relativeTo: .largeTitle) private var scoreSize = CGFloat(UchivaTokens.typeScore)

    private var competition: Competition? { store.saved[reference.competitionId] }
    private var game: CompetitionGame? { competition?.games?.first { $0.id == reference.gameId } }
    private var awaiting: GameCommand? { store.pending?.game == reference ? store.pending : nil }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let competition, let game {
                    score(game, competition: competition)
                    if !historyOnly { controls(game, competition: competition) }
                    if historyOnly || game.status != .live {
                        rallies(game, competition: competition)
                    } else {
                        DisclosureGroup("Rally history", isExpanded: $showRallies) {
                            if showRallies { rallies(game, competition: competition) }
                        }
                        .padding(14)
                        .background(Color(uchiva: UchivaTokens.card), in: RoundedRectangle(cornerRadius: 12))
                    }
                } else if let problem = store.problem {
                    ContentUnavailableView("Game unavailable", systemImage: "exclamationmark.circle", description: Text(problem))
                } else {
                    ProgressView("Loading scoreboard").frame(maxWidth: .infinity)
                }
                if let problem = store.problem, game != nil {
                    Text(problem).font(.footnote).foregroundStyle(.secondary)
                }
            }
            .padding(16)
            .frame(maxWidth: 680)
            .frame(maxWidth: .infinity)
        }
        .background(Color(uchiva: UchivaTokens.panel))
        .navigationTitle(competition?.name ?? "Scoreboard")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            Button("Refresh", systemImage: "arrow.clockwise") {
                Task { await store.refreshForDisplay(reference.competitionId) }
            }
        }
        .refreshable { await store.refreshForDisplay(reference.competitionId) }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            if enteredAtRevision == nil, let fresh = try? await store.refresh(reference.competitionId) {
                enteredAtRevision = fresh.revision ?? 0
            }
            await store.watch(reference.competitionId)
        }
        .task(id: historyOnly || showRallies || game?.status == .finished || game?.status == .abandoned
              ? game.map { $0.historyVersion ?? -1 } : nil) {
            if historyOnly || showRallies || game?.status == .finished || game?.status == .abandoned {
                await loadHistory()
            }
        }
        .onChange(of: competition?.revision) { _, revision in
            guard let revision, let game, let competition else { return }
            if enteredAtRevision == nil {
                enteredAtRevision = revision
                return
            }
            guard !historyOnly, let baseline = enteredAtRevision,
                  game.players.contains(where: { $0.id == viewer.id }) else { return }
            if let successor = competition.successor(of: game), (successor.createdRevision ?? 0) > baseline {
                openRematch(GameReference(competitionId: competition.id, gameId: successor.id))
            } else if (game.dismissalRevision ?? 0) > baseline {
                close()
            }
        }
        .confirmationDialog("Abandon this game?", isPresented: $confirmAbandon, titleVisibility: .visible) {
            Button("Abandon game", role: .destructive) { submit(.abandon) }
        } message: {
            Text("The current score will be saved.")
        }
    }

    private func score(_ game: CompetitionGame, competition: Competition) -> some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 8))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                StatusPill(label: game.result(in: competition), live: game.status == .live, gameStatus: game.status)
                Spacer()
                ElapsedGameTime(start: game.createdAt, end: game.endedAt, live: game.status == .live)
            }
            Text("First to \(game.target) · Win by 2").font(.footnote)
                .foregroundStyle(Color(uchiva: UchivaTokens.mutedText))
            layout {
                ForEach(game.players) { score in
                    let tint = UchivaTokens.playerTints[game.players.first?.id == score.id ? 0 : 1]
                    let emphasized = game.nextServer == score.id || game.winnerId == score.id
                    VStack(spacing: 8) {
                        if let player = competition.roster.first(where: { $0.id == score.id }) {
                            PlayerAvatar(player: player, directory: directory, size: 44)
                        }
                        Text(competition.playerName(score.id)).font(.headline)
                            .multilineTextAlignment(.center)
                        Text(score.score, format: .number)
                            .font(.system(size: scoreSize, weight: .bold, design: .rounded)).monospacedDigit()
                            .lineLimit(1).minimumScaleFactor(0.5)
                        if competition.isOpen, let next = game.nextServer {
                            Label("Serves next", systemImage: "circle.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Color(uchiva: UchivaTokens.action))
                                .opacity(next == score.id ? 1 : 0)
                                .accessibilityHidden(next != score.id)
                        }
                        if !historyOnly && competition.isOpen && game.creatorId == viewer.id && game.status == .live && !game.twoWatch {
                            Button("+1 point") {
                                submit(.points, body: .init(playerId: score.id, actionId: GameCommand.id(), modeVersion: game.modeVersion))
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(store.working || awaiting != nil)
                            .accessibilityLabel("Point for \(competition.playerName(score.id))")
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity)
                    .background(Color(uchiva: tint), in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(
                        Color(uchiva: emphasized ? UchivaTokens.action : UchivaTokens.border)
                    ))
                }
            }
            if competition.isOpen, game.status == .live, game.switchHands == true {
                Label("Switch hands", systemImage: "arrow.left.arrow.right")
                    .font(.callout.weight(.semibold))
            }
        }
    }

    @ViewBuilder private func controls(_ game: CompetitionGame, competition: Competition) -> some View {
        let participates = game.players.contains { $0.id == viewer.id }
        let scorer = game.creatorId == viewer.id
        let successor = competition.successor(of: game)
        if let awaiting {
            Button("Retry \(awaiting.action.label.lowercased())") { submit(awaiting.action, body: awaiting.body) }
                .buttonStyle(.borderedProminent)
                .disabled(store.working)
        }
        VStack(alignment: .leading, spacing: 12) {
            if competition.isOpen, scorer || (game.twoWatch && participates), successor == nil, let history = game.history {
                HStack {
                    correction(.undo, history.undo, version: history.version, modeVersion: game.modeVersion)
                    correction(.redo, history.redo, version: history.version, modeVersion: game.modeVersion)
                }
            }
            if competition.isOpen, game.status == .live, scorer || game.modeVersion != nil {
                Text((game.scoringMode ?? .single).title).font(.footnote)
                if scorer {
                    Button(game.twoWatch ? "Switch to one scorer" : "Enable two-watch scoring") {
                        submit(.scoringMode, body: .init(
                            actionId: GameCommand.id(), modeVersion: game.modeVersion ?? 0,
                            mode: game.twoWatch ? .single : .twoWatch
                        ))
                    }
                    if let takeoverNoticeVersion, takeoverNoticeVersion == game.modeVersion {
                        Text("Check any pending rally with the other player before scoring.").font(.footnote)
                    }
                }
            }
            if competition.isOpen, participates, !scorer, game.status == .live, !game.twoWatch {
                Button("Take over scoring") { submit(.scorer, body: .init(modeVersion: game.modeVersion)) }
            }
            if competition.isOpen, game.status == .live,
               competition.organizer?.id == viewer.id || game.players.contains(where: { $0.id == viewer.id }) {
                Button("Abandon game", role: .destructive) { confirmAbandon = true }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color(uchiva: UchivaTokens.danger))
                    .frame(minHeight: 44)
            }
            if scorer, successor == nil, game.status == .finished, game.winnerId != nil,
               let version = game.historyVersion {
                if competition.isOpen {
                    Button("Rematch") {
                        submit(.rematch, body: .init(actionId: GameCommand.id(), expectedHistoryVersion: version))
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(uchiva: UchivaTokens.action))
                }
                if game.dismissalRevision == nil {
                    Button("Finish") { submit(.dismiss, body: .init(expectedHistoryVersion: version)) }
                }
            }
        }
        .buttonStyle(.bordered)
        .tint(Color(uchiva: UchivaTokens.mutedText))
        .disabled(store.working || awaiting != nil)
    }

    private func correction(
        _ action: GameCommand.Action, _ target: CompetitionGame.Correction?, version: Int, modeVersion: Int?
    ) -> some View {
        Button {
            guard let target else { return }
            submit(action, body: .init(actionId: GameCommand.id(), targetId: target.targetId, expectedSequence: version, modeVersion: modeVersion))
        } label: {
            VStack {
                Text(action.label).font(.headline)
                if let target { Text(target.label).font(.caption) }
            }
            .frame(maxWidth: .infinity)
        }
        .disabled(target == nil)
    }

    private func rallies(_ game: CompetitionGame, competition: Competition) -> some View {
        RallyPanel(
            players: game.players.map { ($0.id, competition.playerName($0.id)) },
            rows: history?.rallies.map(\.scores),
            problem: historyError,
            retry: { Task { await loadHistory() } }
        )
    }

    private func loadHistory() async {
        guard let game else { return }
        let version = game.historyVersion
        historyError = nil
        do {
            let history = try await store.client.history(reference)
            guard !Task.isCancelled, self.game?.historyVersion == version,
                  history.gameId == reference.gameId, history.historyVersion >= (version ?? 0) else { return }
            self.history = history
        } catch is CancellationError { }
        catch { historyError = error.localizedDescription }
    }

    private func submit(_ action: GameCommand.Action, body: GameCommand.Body = .init()) {
        Task {
            let command = GameCommand(game: reference, action: action, body: body)
            guard let saved = await store.submit(command) else { return }
            if action == .rematch, saved.rematchOfId == reference.gameId {
                let target = GameReference(competitionId: reference.competitionId, gameId: saved.id)
                openRematch(target)
            } else if action == .scoringMode, saved.scoringMode == .single {
                takeoverNoticeVersion = saved.modeVersion
            } else if action == .dismiss {
                close()
            }
        }
    }
}

struct RallyPanel: View {
    let players: [(id: String, name: String)]
    let rows: [[String: Int]]?
    let problem: String?
    let retry: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Rally history").font(.headline).accessibilityAddTraits(.isHeader)
            if let rows, !rows.isEmpty {
                ScoreProgressionChart(players: players, rows: rows)
                DisclosureGroup("Rally scores") {
                    ForEach(Array(rows.enumerated()), id: \.offset) { index, scores in
                        let score = players.map { "\($0.name) \(scores[$0.id] ?? 0)" }.joined(separator: ", ")
                        Text("Rally \(index + 1): \(score)").font(.callout)
                    }
                }
            } else if rows != nil {
            Text("No rallies yet").foregroundStyle(.secondary)
            } else if problem == nil {
                ProgressView("Loading rally history")
            }
            if let problem {
                Text(problem).font(.callout).foregroundStyle(.secondary)
                Button("Retry history", action: retry)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(uchiva: UchivaTokens.card), in: RoundedRectangle(cornerRadius: 12))
    }
}

struct ScoreProgressionChart: View {
    let players: [(id: String, name: String)]
    let rows: [[String: Int]]

    private func ink(_ index: Int) -> Color {
        Color(uchiva: index == 0 ? UchivaTokens.action : UchivaTokens.finishedText)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Chart {
                ForEach(Array(rows.enumerated()), id: \.offset) { index, scores in
                    ForEach(players.map(\.id), id: \.self) { id in
                        LineMark(x: .value("Rally", index + 1), y: .value("Points", scores[id] ?? 0))
                            .interpolationMethod(.stepEnd)
                            .foregroundStyle(by: .value("Player", id))
                    }
                }
            }
            .chartForegroundStyleScale(domain: players.map(\.id), range: players.indices.map(ink))
            .chartLegend(.hidden)
            .frame(height: 154)
            .accessibilityHidden(true)
            HStack(spacing: 12) {
                ForEach(Array(players.enumerated()), id: \.offset) { index, player in
                    Label(player.name, systemImage: "circle.fill")
                        .foregroundStyle(ink(index))
                        .font(.caption.weight(.medium))
                }
            }
        }
    }
}

private struct ElapsedGameTime: View {
    let start: String
    let end: String?
    let live: Bool

    var body: some View {
        if let date = timestamp(start) {
            TimelineView(.periodic(from: .now, by: live ? 1 : 3600)) { context in
                if let stop = live ? context.date : end.flatMap(timestamp) {
                    let seconds = max(0, Int(stop.timeIntervalSince(date)))
                    let clock = seconds >= 3600
                        ? String(format: "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
                        : String(format: "%d:%02d", seconds / 60, seconds % 60)
                    Text(clock).font(.title3.weight(.semibold).monospacedDigit())
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Color(uchiva: UchivaTokens.secondary), in: RoundedRectangle(cornerRadius: 8))
                        .accessibilityLabel("Elapsed time \(clock)")
                }
            }
        }
    }

    private func timestamp(_ value: String) -> Date? {
        (try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true))) ??
        (try? Date(value, strategy: .iso8601))
    }
}
