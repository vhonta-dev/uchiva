import SwiftUI
import UchivaCore

struct StatsGame: Decodable, Hashable, Identifiable {
    struct Scores: Decodable, Hashable { let v: Int; let o: Int }
    struct Rally: Decodable, Hashable {
        let index: Int
        let vScore: Int
        let oScore: Int
        let at: String
    }

    let id: String
    let competitionId: String
    let createdAt: String
    let winner: String
    let points: Scores
    let biggestLead: Scores
    let leadChanges: Int
    let turningPoint: Int?
    let progression: [Rally]

    var game: GameReference { GameReference(competitionId: competitionId, gameId: id) }
}

private struct StatsPage: Decodable {
    let games: [StatsGame]
    let nextGameCursor: String?
}

private struct HeadToHead: Decodable {
    struct Record: Decodable {
        struct Rates: Decodable { let v: Double?; let o: Double? }
        struct Streak: Decodable { let side: String; let length: Int }

        let games: Int
        let wins: StatsGame.Scores
        let points: StatsGame.Scores
        let longestStreak: StatsGame.Scores
        let pointShare: Rates
        let currentStreak: Streak?
    }

    struct Result: Decodable { let winner: String }
    let record: Record
    let form: [Result]
    let games: [StatsGame]
    let nextGameCursor: String?
}

struct StatsView: View {
    let session: SessionStore
    let viewer: Player
    let open: (StatsGame, String) -> Void
    @State private var opponents: [Player]?
    @State private var selected = ""
    @State private var selectedRecord: HeadToHead?
    @State private var page: StatsPage?
    @State private var history: [String?] = [nil]
    @State private var loadedOpponent: String?
    @State private var loading = false
    @State private var problem: String?
    @State private var retry = 0

    var body: some View {
        List {
            if let opponents {
                if opponents.isEmpty {
                    ContentUnavailableView(
                        "No head-to-head stats yet",
                        systemImage: "chart.bar.xaxis",
                        description: Text("Finish a game to see it here.")
                    )
                } else {
                    Picker("Opponent", selection: $selected) {
                        ForEach(opponents) { Text($0.displayName).tag($0.id) }
                    }
                }
            } else if problem == nil {
                ProgressView("Loading opponents")
            }

            if loadedOpponent == selected, let record = selectedRecord?.record,
               let name = opponents?.first(where: { $0.id == selected })?.displayName {
                Section("Head-to-head") {
                    playerRecord(viewer.displayName, wins: record.wins.v, points: record.points.v,
                                 rate: record.pointShare.v, streak: record.longestStreak.v)
                    playerRecord(name, wins: record.wins.o, points: record.points.o,
                                 rate: record.pointShare.o, streak: record.longestStreak.o)
                    if let streak = record.currentStreak {
                        LabeledContent("Current win streak", value: "\(streak.side == "v" ? viewer.displayName : name) · \(streak.length)")
                    }
                    if record.games < 5 { Text("Rates need at least five finished games.").font(.footnote) }
                    if let form = selectedRecord?.form, !form.isEmpty {
                        Text(form.prefix(10).map { $0.winner == "v" ? "W" : "L" }.joined(separator: "  "))
                            .font(.subheadline.monospaced())
                            .accessibilityLabel("Recent results, newest first")
                            .accessibilityValue(form.prefix(10).map { $0.winner == "v" ? "Win" : "Loss" }.joined(separator: ", "))
                    }
                }
                if let page {
                    Section("Finished games") {
                        ForEach(page.games) { game in
                            Button { open(game, name) } label: {
                                LabeledContent(game.winner == "v" ? "Win" : "Loss", value: "\(game.points.v) – \(game.points.o)")
                            }
                        }
                        HStack {
                            Button("Newer") { move(to: Array(history.dropLast())) }.disabled(history.count <= 1)
                            Spacer()
                            Button("Older") {
                                if let cursor = page.nextGameCursor { move(to: history + [cursor]) }
                            }
                            .disabled(page.nextGameCursor == nil)
                        }
                        .buttonStyle(.borderless)
                        .disabled(loading)
                    }
                }
            } else if loading {
                ProgressView("Loading games")
            }
            if let problem {
                Text(problem).foregroundStyle(.secondary)
                Button("Retry") { retry += 1 }
            }
        }
        .navigationTitle("Stats")
        .task(id: retry) {
            if opponents == nil { await loadOpponents() }
            else if !selected.isEmpty { await loadPair(selected) }
        }
        .task(id: selected) {
            guard !selected.isEmpty, loadedOpponent != selected else { return }
            await loadPair(selected)
        }
        .refreshable {
            await loadOpponents()
            if !selected.isEmpty { await loadPair(selected) }
        }
    }

    private func playerRecord(_ name: String, wins: Int, points: Int, rate: Double?, streak: Int) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.headline)
            Text("\(wins) wins · \(points) points · Longest streak \(streak)").font(.subheadline)
            if let rate { Text("Point share \(rate.formatted(.percent.precision(.fractionLength(1))))").font(.footnote) }
        }
    }

    private func loadOpponents() async {
        struct Result: Decodable { let opponents: [Player] }
        do {
            let result: Result = try await session.authorized { try await session.api.get("/api/stats/opponents", token: $0) }
            opponents = result.opponents
            if !result.opponents.contains(where: { $0.id == selected }) { selected = result.opponents.first?.id ?? "" }
            problem = nil
        } catch is CancellationError { }
        catch { problem = error.localizedDescription }
    }

    private func loadPair(_ opponent: String) async {
        loading = true
        problem = nil
        defer { if selected == opponent { loading = false } }
        do {
            let record: HeadToHead = try await session.authorized {
                try await session.api.get("/api/stats/head-to-head", token: $0, query: [
                    .init(name: "opponentId", value: opponent),
                    .init(name: "timeZone", value: TimeZone.current.identifier),
                ])
            }
            guard selected == opponent, !Task.isCancelled else { return }
            selectedRecord = record
            page = StatsPage(games: record.games, nextGameCursor: record.nextGameCursor)
            loadedOpponent = opponent
            history = [nil]
        } catch is CancellationError { }
        catch { if selected == opponent { problem = error.localizedDescription } }
    }

    private func move(to stack: [String?]) {
        guard let entry = stack.last else { return }
        let opponent = selected
        loading = true
        Task {
            defer { if selected == opponent { loading = false } }
            do {
                let older: StatsPage
                if let cursor = entry {
                    older = try await session.authorized {
                        try await session.api.get("/api/stats/head-to-head/games", token: $0, query: [
                            .init(name: "opponentId", value: opponent), .init(name: "before", value: cursor),
                        ])
                    }
                } else if let record = selectedRecord {
                    older = StatsPage(games: record.games, nextGameCursor: record.nextGameCursor)
                } else {
                    return
                }
                guard opponent == selected else { return }
                page = older
                history = stack
                problem = nil
            } catch {
                if opponent == selected { problem = error.localizedDescription }
            }
        }
    }
}

struct StatsGameView: View {
    let game: StatsGame
    let viewer: String
    let opponent: String
    let open: () -> Void

    var body: some View {
        List {
            Section("Result") {
                LabeledContent(game.winner == "v" ? viewer : opponent, value: "\(game.points.v) – \(game.points.o)")
                LabeledContent("Lead changes", value: "\(game.leadChanges)")
                LabeledContent("Largest lead", value: "\(viewer) \(game.biggestLead.v) · \(opponent) \(game.biggestLead.o)")
                if let rally = game.turningPoint {
                    LabeledContent("Winner stayed ahead from", value: "Rally \(rally)")
                }
                Button("Open saved scoreboard", action: open)
            }
            Section("Rally progression") {
                ForEach(game.progression, id: \.index) { rally in
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Rally \(rally.index) · \(rally.vScore) – \(rally.oScore)").font(.headline)
                        Text(rally.at).font(.footnote).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Finished game")
    }
}
