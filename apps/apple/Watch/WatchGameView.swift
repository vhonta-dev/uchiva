import SwiftUI
import UchivaCore

struct WatchGameView: View {
    let store: WatchStore
    let snapshot: WatchSnapshot
    let interactive: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.isLuminanceReduced) private var dimmed
    @State private var management = false
    @State private var choosingGesture = false
    @State private var confirmingAbandon = false
    @State private var touchedActionPage = UUID()
    @State private var actionPageAtTop = true
    @State private var contacts = Set<SpatialEventCollection.Event.ID>()
    @State private var samples: [WatchTouch] = []
    @State private var start: ContinuousClock.Instant?
    @State private var released = false
    @State private var canceled = false

    private var ordered: [WatchSnapshot.Score] {
        let players = store.score
        if let wearer = players.first(where: { $0.id == store.outbox.account?.playerId }),
           let opponent = players.first(where: { $0.id != wearer.id }) {
            return [wearer, opponent]
        }
        return players
    }

    private var nextServer: String? {
        let scores = store.score
        guard snapshot.competitionOpen, snapshot.result == nil else { return nil }
        return ScoringRules.nextServer(
            first: snapshot.firstServerId, players: scores.map(\.id), scores: scores.map(\.score), target: snapshot.target
        )
    }

    var body: some View {
        Group {
            if management {
                if choosingGesture {
                    gestureSelection
                } else if confirmingAbandon {
                    abandonConfirmation
                } else {
                    actions
                }
            } else if let result = snapshot.result {
                final(result)
            } else {
                live
            }
        }
        .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
        .background(Color(uchiva: UchivaTokens.header).ignoresSafeArea())
        .overlay {
            if !management && store.switchCue && interactive {
                SwitchHandsWave(startedAt: reduceMotion ? nil : store.switchWaveAt)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .onChange(of: interactive) { _, value in
            if !value { resetGesture() }
        }
        .task(id: touchedActionPage) {
            guard management, !choosingGesture, !confirmingAbandon, snapshot.result == nil, !voiceOver, interactive else { return }
            do {
                try await Task.sleep(for: .seconds(8))
                if !voiceOver, store.snapshot?.result == nil { management = false }
            } catch { }
        }
    }

    private var live: some View {
        GeometryReader { geometry in
            VStack(spacing: 4) {
                ForEach(ordered) { player in scoreRow(player) }
                Text(interactive ? (statusLine ?? " ") : " ")
                    .font(.caption2.weight(.medium))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
                    .lineLimit(2, reservesSpace: true)
                    .padding(.top, 3)
                    .accessibilityHidden(!interactive || statusLine == nil)
            }
            .padding(.horizontal, 7)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            .gesture(scoringGesture(width: geometry.size.width))
            .accessibilityElement(children: .combine)
            .accessibilityActions {
                if store.canInput {
                    Button("Point for me") { store.point(wearer: true, beganAt: ContinuousClock().now) }
                    if !snapshot.twoWatch {
                        Button("Point for opponent") { store.point(wearer: false, beganAt: ContinuousClock().now) }
                    }
                }
                if store.canHold { Button("Undo last rally", action: store.hold) }
                Button("Game actions", action: showManagement)
            }
        }
    }

    private func scoreRow(_ player: WatchSnapshot.Score) -> some View {
        let serves = nextServer == player.id
        return HStack(spacing: 6) {
            VStack(alignment: .leading, spacing: 2) {
                Text(player.name)
                    .font(.headline)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                Text("Serves next")
                    .font(.caption2.weight(.semibold))
                    .opacity(serves ? 1 : 0)
                    .accessibilityHidden(!serves)
            }
            Spacer(minLength: 3)
            Text(player.score, format: .number)
                .font(.system(.largeTitle, design: .rounded, weight: .bold)).monospacedDigit()
                .accessibilityLabel("Score \(player.score)")
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .frame(maxHeight: .infinity)
        .background {
            if serves && !dimmed {
                RoundedRectangle(cornerRadius: 10).fill(Color(uchiva: UchivaTokens.servingRow))
            }
        }
        .overlay {
            if serves && dimmed {
                RoundedRectangle(cornerRadius: 10)
                    .strokeBorder(Color(uchiva: UchivaTokens.rose), lineWidth: 1)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var statusLine: String? {
        if let feedback = store.feedback { return feedback }
        if store.pendingAction != nil { return "Checking game action…" }
        if store.switchCue { return "Switch hands" }
        if store.queuedCount > 0 { return "\(store.queuedCount) waiting" }
        if let status = store.status { return status }
        if snapshot.result == nil {
            if !snapshot.canScore { return "Opponent is scoring" }
            if snapshot.twoWatch { return store.swipeForPoint ? "Swipe left to score" : "Tap to score" }
            return "Tap: you\nSwipe left: opponent"
        }
        return nil
    }

    private func final(_ result: String) -> some View {
        VStack(spacing: 5) {
            Text(result).font(.headline).multilineTextAlignment(.center)
                .foregroundStyle(Color(uchiva: snapshot.confirmedWearerWin ? UchivaTokens.rose : UchivaTokens.headerText))
            Text(ordered.map { String($0.score) }.joined(separator: " – "))
                .font(.system(size: 42, weight: .bold, design: .rounded)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.65)
            Text(ordered.map(\.name).joined(separator: " · ")).font(.caption2).lineLimit(2)
            let otherGames = store.offers?.activeGames?.filter { $0.game != snapshot.game.reference } ?? []
            if otherGames.count == 1, let activeGame = otherGames.first {
                Button("Resume game") { store.select(activeGame.game) }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(uchiva: UchivaTokens.action))
            } else if !otherGames.isEmpty {
                Button("Games", action: store.leave).buttonStyle(.borderedProminent)
            } else if snapshot.canRematch || store.pendingAction == .rematch {
                Button(store.pendingAction == .rematch ? "Checking rematch…" : "Rematch") { store.manage(.rematch) }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(uchiva: UchivaTokens.action))
                    .disabled(store.pendingAction != nil || !interactive)
            } else {
                Button("Games", action: store.leave).buttonStyle(.bordered)
            }
            Button("Game actions", systemImage: "chevron.up", action: showManagement)
                .labelStyle(.iconOnly)
                .buttonStyle(.plain)
                .accessibilityLabel("Game actions")
        }
        .padding(.horizontal, 7)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            if let startedAt = store.victoryAt, snapshot.confirmedWearerWin, interactive && !reduceMotion {
                VictoryBurst(startedAt: startedAt).allowsHitTesting(false).accessibilityHidden(true)
            }
        }
        .simultaneousGesture(DragGesture(minimumDistance: 24).onEnded { value in
            if value.translation.height < -24 && abs(value.translation.width) < -value.translation.height {
                showManagement()
            }
        })
    }

    private var actions: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text("Game actions").font(.headline).accessibilityAddTraits(.isHeader)
                if let result = snapshot.result { Text(result).font(.caption) }
                if let text = statusLine { Text(text).font(.caption2) }
                if store.queuedCount > 0 || store.pendingAction != nil {
                    Button("Check saved score", action: store.kick)
                }
                if snapshot.competitionOpen {
                    if snapshot.canChangeScoringMode == true || (snapshot.modeVersion ?? 0) > 0 {
                        Text((snapshot.scoringMode ?? .single).title).font(.caption)
                    }
                    if snapshot.twoWatch && snapshot.result == nil {
                        Button {
                            choosingGesture = true
                            touchedActionPage = UUID()
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Scoring gesture")
                                Text(store.swipeForPoint ? "Swipe left to score" : "Tap to score").font(.caption2)
                            }
                        }
                    }
                    if snapshot.canChangeScoringMode == true {
                        Button(snapshot.twoWatch ? "Switch to one scorer" : "Enable two-watch scoring") { manage(.scoringMode) }
                            .disabled(store.pendingAction != nil)
                    }
                    if store.pendingAction == .scoringMode { Text("Checking scoring mode…").font(.caption2) }
                    if snapshot.canTakeOver {
                        Button("Score from this watch") { manage(.takeover) }
                            .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                    if snapshot.twoWatch && store.queuedCount > 0 && store.canHold {
                        Button("Undo waiting point", action: store.hold)
                    } else if let undo = snapshot.undo {
                        Button { manage(.undo) } label: {
                            VStack(alignment: .leading) { Text("Undo"); Text(undo.label).font(.caption2) }
                        }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                    if let redo = snapshot.redo {
                        Button { manage(.redo) } label: {
                            VStack(alignment: .leading) { Text("Redo"); Text(redo.label).font(.caption2) }
                        }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                }
                if snapshot.canAbandon == true {
                    Button("Abandon game", role: .destructive) {
                        confirmingAbandon = true
                        touchedActionPage = UUID()
                    }
                    .disabled(store.pendingAction != nil || store.queuedCount > 0)
                }
                if snapshot.canFinish {
                    Button("Finish") { manage(.finish) }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                }
                Button("Back to score") { management = false }
                Button("Games", action: store.leave)
                Button(action: store.toggleVictoryHaptics) {
                    LabeledContent("Victory haptics", value: store.victoryHaptics ? "On" : "Off")
                }
            }
            .padding(.horizontal, 8)
        }
        .onScrollGeometryChange(for: CGFloat.self) { geometry in
            geometry.contentOffset.y + geometry.contentInsets.top
        } action: { _, offset in
            actionPageAtTop = offset <= 2
            touchedActionPage = UUID()
        }
        .simultaneousGesture(DragGesture(minimumDistance: 18)
            .onChanged { _ in touchedActionPage = UUID() }
            .onEnded { value in
                if actionPageAtTop, value.translation.height >= 28,
                   value.translation.height > abs(value.translation.width) * 1.7 {
                    management = false
                }
            })
    }

    private var gestureSelection: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text("Scoring gesture").font(.headline).accessibilityAddTraits(.isHeader)
                gestureChoice("Tap to score", swipe: false)
                gestureChoice("Swipe left to score", swipe: true)
                Button("Back to actions", action: closeSelection)
            }
            .padding(.horizontal, 8)
        }
    }

    private func gestureChoice(_ label: String, swipe: Bool) -> some View {
        let selected = store.swipeForPoint == swipe
        return Button {
            store.setPointGesture(swipe: swipe)
        } label: {
            HStack {
                Text(label)
                Spacer()
                if selected { Image(systemName: "checkmark").font(.body.weight(.semibold)) }
            }
            .frame(minHeight: 34)
        }
        .buttonStyle(.borderedProminent)
        .tint(selected ? Color(uchiva: UchivaTokens.servingRow) : Color(uchiva: UchivaTokens.headerText).opacity(0.18))
        .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var abandonConfirmation: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text("Abandon game?").font(.headline)
                Text("The current score will be saved.").font(.caption)
                Button("Abandon game", role: .destructive) {
                    store.manage(.abandon)
                    closeSelection()
                }
                .disabled(snapshot.canAbandon != true || store.pendingAction != nil || store.queuedCount > 0)
                Button("Cancel", action: closeSelection)
            }
            .padding(.horizontal, 8)
        }
    }

    private func closeSelection() {
        choosingGesture = false
        confirmingAbandon = false
        touchedActionPage = UUID()
    }

    private func showManagement() {
        guard interactive else { return }
        management = true
        touchedActionPage = UUID()
        resetGesture()
    }

    private func manage(_ action: WatchCommand.Action) {
        touchedActionPage = UUID()
        store.manage(action)
    }

    private func scoringGesture(width: Double) -> some Gesture {
        SpatialEventGesture()
            .onChanged { events in sample(events) }
            .onEnded { events in
                sample(events)
                defer { resetGesture() }
                guard interactive, !canceled, let start else { return }
                switch WatchGesture.classify(samples, width: width, contacts: contacts.count, released: released) {
                case .wearerPoint: store.scoreGesture(swipe: false, beganAt: start)
                case .opponentPoint: store.scoreGesture(swipe: true, beganAt: start)
                case .hold: store.hold()
                case .management: showManagement()
                case nil: break
                }
            }
    }

    private func sample(_ events: SpatialEventCollection) {
        guard interactive else { resetGesture(); return }
        if start == nil, !events.isEmpty { start = ContinuousClock().now }
        for event in events {
            contacts.insert(event.id)
            if event.phase == .cancelled || event.kind != .touch { canceled = true }
            if event.phase == .ended { released = true }
            guard contacts.count == 1 else { continue }
            if let last = samples.last, last.time == event.timestamp, last.x == event.location.x, last.y == event.location.y {
                continue
            }
            samples.append(WatchTouch(time: event.timestamp, x: event.location.x, y: event.location.y))
        }
    }

    private func resetGesture() {
        contacts.removeAll()
        samples.removeAll()
        start = nil
        released = false
        canceled = false
    }
}
