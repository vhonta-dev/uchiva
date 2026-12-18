import Foundation
import Observation
import UchivaCore
import WatchKit

@MainActor
@Observable
final class WatchStore {
    private let link = WatchLink()
    private let storage = WatchStorage()
    private(set) var outbox = WatchOutbox()
    private(set) var snapshot: WatchSnapshot?
    private(set) var offers: WatchOffers?
    private(set) var status: String?
    private(set) var feedback: String?
    private(set) var switchCue = false
    private(set) var switchWaveAt: Date?
    private(set) var victoryAt: Date?
    private(set) var victoryHaptics = UserDefaults.standard.object(forKey: "victoryHaptics") as? Bool ?? true
    private(set) var lastPointAt: ContinuousClock.Instant?
    private(set) var active = false
    private(set) var swipeForPoint = UserDefaults.standard.bool(forKey: "swipeForPoint")

    func toggleVictoryHaptics() {
        victoryHaptics.toggle()
        UserDefaults.standard.set(victoryHaptics, forKey: "victoryHaptics")
    }

    func setPointGesture(swipe: Bool) {
        swipeForPoint = swipe
        UserDefaults.standard.set(swipe, forKey: "swipeForPoint")
    }

    func scoreGesture(swipe: Bool, beganAt: ContinuousClock.Instant) {
        if snapshot?.twoWatch == true {
            if swipe == swipeForPoint { point(wearer: true, beganAt: beganAt) }
        } else {
            point(wearer: !swipe, beganAt: beganAt)
        }
    }

    @ObservationIgnored private var syncing = false
    @ObservationIgnored private var reachable = false
    @ObservationIgnored private var readOffers = Date.distantPast
    @ObservationIgnored private var enteredRevision: Int?
    @ObservationIgnored private var discardEffectsOnRefresh = true
    @ObservationIgnored private var boundaryKeys = Set<[Int]>()
    @ObservationIgnored private var cueTask: Task<Void, Never>?
    @ObservationIgnored private var victoryTask: Task<Void, Never>?

    var selected: GameReference? { outbox.selected }
    var score: [WatchSnapshot.Score] { snapshot.map { outbox.projected($0) } ?? [] }
    var queuedCount: Int { outbox.points.filter { $0.game == selected }.count }
    var pendingAction: WatchCommand.Action? { outbox.management?.command.action }

    var canInput: Bool {
        guard active, let snapshot else { return false }
        let displayed = score.map(\.score)
        let modeVersion = snapshot.modeVersion ?? 0
        let stalePoint = outbox.points.contains { $0.game == selected && ($0.command.modeVersion ?? 0) != modeVersion }
        return !stalePoint && (!snapshot.twoWatch || queuedCount == 0) &&
            snapshot.canScore && snapshot.result == nil &&
            (outbox.management == nil || outbox.management?.game != selected) &&
            (outbox.deferredUndo == nil || outbox.deferredUndo?.game != selected) && outbox.points.count < WatchOutbox.pointLimit &&
            !ScoringRules.hasWinner(displayed, target: snapshot.target)
    }

    var canHold: Bool {
        guard active, let snapshot, snapshot.canScore, pendingAction == nil, outbox.deferredUndo == nil else { return false }
        return !snapshot.twoWatch || queuedCount > 0 || snapshot.undo?.playerId == outbox.account?.playerId && snapshot.undo != nil
    }

    init() {
        do { outbox = try storage.load() }
        catch { status = "Uchiva could not read saved watch actions." }

        link.onHint = { [weak self] hint in
            guard let self else { return }
            if hint.account != self.outbox.account {
                // A context can be delayed. Confirm the scope with the live phone before replacing account state.
                self.readOffers = .distantPast
                self.snapshot = nil
                self.offers = nil
            } else if let changed = hint.game, let selected = self.selected,
                      changed.competitionId == selected.competitionId,
                      (hint.revision ?? 0) <= (self.snapshot?.revision ?? -1) {
                return
            }
            self.kick()
        }
        link.onReachability = { [weak self] in
            guard let self else { return }
            if !self.link.ready {
                self.reachable = false
                self.discardEffectsOnRefresh = true
            }
            self.kick()
        }
        link.activate()
    }

    func run() async {
        active = true
        discardEffectsOnRefresh = true
        readOffers = .distantPast
        while !Task.isCancelled {
            await sync()
            try? await Task.sleep(for: .seconds(2))
        }
    }

    func deactivate() {
        active = false
        discardEffectsOnRefresh = true
        clearCue()
        clearVictory()
    }

    func select(_ game: GameReference) {
        guard selected != game else { kick(); return }
        var state = outbox
        state.selected = game
        if persist(state) {
            resetDisplay()
            kick()
        }
    }

    func leave() {
        var state = outbox
        state.selected = nil
        if persist(state) { resetDisplay() }
    }

    func point(wearer: Bool, beganAt: ContinuousClock.Instant) {
        guard canInput, let snapshot, let selected,
              lastPointAt.map({ $0.duration(to: beganAt) >= .seconds(1) }) ?? true,
              let account = outbox.account,
              let player = snapshot.players.first(where: { ($0.id == account.playerId) == wearer })
        else { return }

        if snapshot.twoWatch && !wearer { return }
        let command = WatchCommand(
            action: .point, target: player.id, version: snapshot.twoWatch ? snapshot.historyVersion : nil,
            modeVersion: snapshot.modeVersion.flatMap { $0 > 0 ? $0 : nil }
        )
        var state = outbox
        guard state.append(.init(game: selected, command: command)), persist(state) else { return }
        lastPointAt = ContinuousClock().now
        feedback = nil
        haptic(wearer ? .directionUp : .directionDown)
        reachedBoundary(delayed: true)
        kick()
    }

    func hold() {
        guard canHold, let snapshot, let selected else { return }
        if let latest = outbox.points.last(where: { $0.game == selected }) {
            var state = outbox
            if state.removeUnsent(latest) {
                if persist(state) {
                    clearCue()
                    rearmBoundary()
                    haptic(.success)
                    feedback = "Rally undone"
                }
            } else {
                state.deferredUndo = latest
                if persist(state) {
                    feedback = "Checking the last point"
                    kick()
                }
            }
        } else if let target = snapshot.undo, target.label.hasPrefix("Point for ") {
            enqueue(.init(action: .undo, target: target.targetId, version: snapshot.historyVersion,
                          modeVersion: snapshot.modeVersion.flatMap { $0 > 0 ? $0 : nil }))
        }
    }

    func manage(_ action: WatchCommand.Action) {
        guard let snapshot, active, snapshot.competitionOpen || action == .finish,
              (outbox.points.isEmpty || action == .scoringMode), pendingAction == nil
        else { return }
        switch action {
        case .undo, .redo:
            if let target = action == .undo ? snapshot.undo : snapshot.redo {
                enqueue(.init(action: action, target: target.targetId, version: snapshot.historyVersion,
                              modeVersion: snapshot.modeVersion.flatMap { $0 > 0 ? $0 : nil }))
            }
        case .takeover:
            if snapshot.canTakeOver {
                enqueue(.init(action: action, modeVersion: snapshot.modeVersion.flatMap { $0 > 0 ? $0 : nil }))
            }
        case .scoringMode:
            if snapshot.canChangeScoringMode == true {
                enqueue(.init(action: action, modeVersion: snapshot.modeVersion ?? 0, mode: snapshot.twoWatch ? .single : .twoWatch))
            }
        case .rematch:
            if snapshot.canRematch { enqueue(.init(action: action, version: snapshot.historyVersion)) }
        case .abandon:
            if snapshot.canAbandon == true { enqueue(.init(action: action)) }
        case .finish:
            if snapshot.canFinish { enqueue(.init(action: action, version: snapshot.historyVersion)) }
        case .point:
            break
        }
    }

    func openOnPhone(_ invitation: GameInvitation) {
        guard let account = outbox.account else { return }
        Task {
            do {
                let reply = try await link.request(WatchRequest(
                    operation: .openOnPhone, account: account, game: invitation.game, invitationId: invitation.id
                ))
                guard reply.account == account, outbox.account == account, reply.status == .ok else {
                    handleAccount(reply)
                    feedback = reply.message ?? "This invitation could not be opened."
                    return
                }
                feedback = "Open the invitation in Uchiva on iPhone."
            } catch {
                feedback = "Connect to iPhone to open the invitation."
            }
        }
    }

    func kick() {
        guard active else { return }
        Task { await sync() }
    }

    private func enqueue(_ command: WatchCommand) {
        guard let selected, pendingAction == nil else { return }
        var state = outbox
        if command.action == .scoringMode { state.deferredUndo = nil }
        state.management = QueuedWatchAction(game: selected, command: command)
        if persist(state) {
            feedback = nil
            kick()
        }
    }

    private func sync() async {
        guard active, !syncing else { return }
        guard link.ready else {
            status = link.hasCompanion ? "Waiting for iPhone" : "Install Uchiva on the paired iPhone."
            reachable = false
            return
        }
        syncing = true
        defer { syncing = false }
        do {
            if !reachable || outbox.account == nil || Date().timeIntervalSince(readOffers) >= 5 {
                let reply = try await link.request(WatchRequest(operation: .offers))
                guard reply.status == .ok, let account = reply.account, let offers = reply.offers else {
                    handleAccount(reply)
                    status = reply.message ?? "Waiting for iPhone"
                    return
                }
                setAccount(account)
                self.offers = offers
                readOffers = .now
                reachable = true
            }
            guard let account = outbox.account else { return }
            if let selected {
                let reply = try await link.request(WatchRequest(operation: .snapshot, account: account, game: selected))
                guard applyRead(reply, selected: selected, account: account) else { return }
            }
            status = nil
            if let action = outbox.management, active, action.command.action == .scoringMode {
                try await deliverManagement(action, account: account)
                if outbox.management != nil { return }
            }
            while active, let head = outbox.points.first, outbox.account == account {
                guard try await deliverPoint(head, account: account), !Task.isCancelled else { return }
            }
            if let action = outbox.management, active, outbox.account == account {
                try await deliverManagement(action, account: account)
            }
        } catch WatchLink.LinkError.incompatible {
            snapshot = nil
            offers = nil
            status = "Update Uchiva on both devices."
        } catch {
            if active {
                status = "Waiting for iPhone"
                reachable = false
                discardEffectsOnRefresh = true
            }
        }
    }

    private func applyRead(_ reply: WatchReply, selected: GameReference, account: WatchAccount) -> Bool {
        switch reply.status {
        case .ok:
            guard let saved = reply.snapshot, reply.account == account, saved.matches(selected, account: account),
                  outbox.account == account else { return false }
            apply(saved, account: account)
            return true
        case .missing, .rejected:
            guard reply.account == account, outbox.account == account else { return false }
            if selected == self.selected {
                var state = outbox
                state.selected = nil
                state.discardPoints(in: selected)
                if state.management?.game == selected { state.management = nil }
                if state.deferredUndo?.game == selected { state.deferredUndo = nil }
                if persist(state) { resetDisplay() }
            }
            feedback = reply.message ?? "This game is unavailable."
            return true
        default:
            handleAccount(reply)
            status = reply.message ?? "Waiting for iPhone"
            return false
        }
    }

    private func deliverPoint(_ head: QueuedWatchAction, account: WatchAccount) async throws -> Bool {
        var state = outbox
        guard let attempted = state.markFirstAttempted(), persist(state) else { return false }
        let reply = try await link.request(WatchRequest(operation: .command, account: account, game: head.game, command: attempted.command))

        guard outbox.account == account, outbox.points.first?.command.id == head.command.id,
              reply.account == account else { handleAccount(reply); return false }
        switch reply.status {
        case .saved:
            guard reply.actionId == head.command.id else { return false }
            // Keep the projection until the phone can return the authoritative score.
            guard let saved = reply.snapshot, saved.matches(head.game, account: account) else { return false }
            var state = outbox
            state.confirm(game: head.game, ids: [head.command.id])
            guard persist(state) else { return false }
            apply(saved, account: account)
            return true
        case .missing, .rejected:
            let message = reply.code == "SCORING_MODE_CHANGED"
                ? "Point not saved. Check the rally with the organizer." : reply.message
            let read = try await link.request(WatchRequest(operation: .snapshot, account: account, game: head.game))
            guard outbox.account == account else { return false }
            if let saved = read.snapshot, saved.matches(head.game, account: account), read.account == account {
                if saved.recentActionIds.contains(head.command.id) {
                    apply(saved, account: account)
                    return outbox.points.first?.command.id != head.command.id
                }
                rollback(head.game, message: message)
                apply(saved, account: account)
            } else if read.status == .missing || read.status == .rejected {
                rollback(head.game, message: message)
                if selected == head.game { leave() }
            } else {
                handleAccount(read)
                return false
            }
            return true
        default:
            handleAccount(reply)
            status = reply.message ?? "Waiting to confirm the score"
            return false
        }
    }

    private func deliverManagement(_ pending: QueuedWatchAction, account: WatchAccount) async throws {
        if pending.attempted, pending.command.action == .takeover {
            let read = try await link.request(WatchRequest(operation: .snapshot, account: account, game: pending.game))
            if read.account == account, outbox.account == account, read.status == .missing || read.status == .rejected {
                completeManagement(pending, message: read.message ?? "This game is unavailable.")
                return
            }
            guard let snapshot = read.snapshot, read.account == account, snapshot.matches(pending.game, account: account),
                  outbox.account == account else { handleAccount(read); return }
            completeManagement(pending, message: snapshot.organizerId == account.playerId && !snapshot.twoWatch ? "Scoring from this watch" : "Takeover was unconfirmed. Try again.")
            apply(snapshot, account: account)
            return
        }

        var state = outbox
        var attempted = pending
        attempted.attempted = true
        state.management = attempted
        guard persist(state) else { return }
        let reply = try await link.request(WatchRequest(operation: .command, account: account, game: pending.game, command: pending.command))
        guard outbox.account == account, reply.account == account,
              outbox.management?.command.id == pending.command.id else { handleAccount(reply); return }
        switch reply.status {
        case .saved:
            guard reply.actionId == pending.command.id else { return }
            if pending.command.action == .scoringMode {
                guard let saved = reply.snapshot, saved.matches(pending.game, account: account) else { return }
                let message = saved.scoringMode == .single ? "Check any pending rally with the other player before scoring." : nil
                completeManagement(pending, message: message)
                apply(saved, account: account)
                return
            }
            completeManagement(pending, message: nil)
            if let saved = reply.snapshot, saved.matches(pending.game, account: account) {
                apply(saved, account: account)
            }
            if pending.game == selected, pending.command.action == .rematch,
               let successor = reply.successor, successor.gameId != pending.game.gameId,
               UUID(uuidString: successor.gameId) != nil {
                select(GameReference(competitionId: pending.game.competitionId, gameId: successor.gameId))
            } else if pending.game == selected, pending.command.action == .finish {
                leave()
            }
        case .rejected, .missing:
            completeManagement(pending, message: reply.message ?? "The action could not be saved.")
        default:
            handleAccount(reply)
            status = reply.message ?? "Checking the game action"
        }
    }

    private func completeManagement(_ action: QueuedWatchAction, message: String?) {
        var state = outbox
        guard state.management?.command.id == action.command.id else { return }
        state.management = nil
        guard persist(state) else { return }
        feedback = message
        if message == nil && action.command.action == .undo {
            clearCue()
            haptic(.success)
            feedback = "Rally undone"
        }
    }

    private func apply(_ saved: WatchSnapshot, account: WatchAccount) {
        let reference = saved.game.reference
        guard outbox.account == account, saved.matches(reference, account: account) else { return }
        if selected == reference, let current = snapshot, saved.revision < current.revision { return }

        var state = outbox
        state.confirm(game: reference, ids: Set(saved.recentActionIds))
        if let waiting = state.deferredUndo, waiting.game == reference,
           !state.points.contains(where: { $0.command.id == waiting.command.id }) {
            state.deferredUndo = nil
            if saved.undo?.targetId == waiting.command.id, saved.undo?.label.hasPrefix("Point for ") == true,
               (waiting.command.modeVersion ?? 0) == (saved.modeVersion ?? 0), state.management == nil {
                state.management = QueuedWatchAction(
                    game: reference, command: .init(action: .undo, target: waiting.command.id, version: saved.historyVersion,
                                                   modeVersion: waiting.command.modeVersion)
                )
            } else {
                feedback = "The last rally can no longer be undone."
            }
        }
        if state != outbox { _ = persist(state) }
        guard selected == reference else { return }

        let before = score.map(\.score)
        let previous = snapshot
        snapshot = saved
        if enteredRevision == nil { enteredRevision = saved.revision }
        if let entered = enteredRevision, saved.players.contains(where: { $0.id == account.playerId }) {
            if let successor = saved.rematch, successor.createdRevision > entered, pendingAction != .rematch,
               successor.gameId != reference.gameId, UUID(uuidString: successor.gameId) != nil {
                select(GameReference(competitionId: reference.competitionId, gameId: successor.gameId))
                return
            }
            if let dismissal = saved.dismissalRevision, dismissal > entered {
                leave()
                return
            }
        }
        if saved.result != nil || !saved.competitionOpen { clearCue() }
        if !saved.confirmedWearerWin {
            clearVictory()
        } else if active, !discardEffectsOnRefresh, let previous, previous.result == nil,
                  saved.revision > previous.revision, saved.confirmedWearerWin {
            showVictory()
        }
        let changed = score.map(\.score)
        if changed.reduce(0, +) < before.reduce(0, +) {
            clearCue()
            rearmBoundary()
        }
        if !discardEffectsOnRefresh && previous != nil && changed.reduce(0, +) > before.reduce(0, +) {
            reachedBoundary(delayed: false)
        }
        discardEffectsOnRefresh = false
    }

    private func rollback(_ game: GameReference, message: String?) {
        var state = outbox
        state.discardPoints(in: game)
        if state.deferredUndo?.game == game { state.deferredUndo = nil }
        if persist(state) {
            clearCue()
            rearmBoundary()
            haptic(.failure)
            feedback = message ?? "The point could not be saved."
        }
    }

    private func handleAccount(_ reply: WatchReply) {
        switch reply.status {
        case .signedOut: setAccount(nil)
        case .differentAccount: setAccount(reply.account)
        default: break
        }
    }

    private func setAccount(_ account: WatchAccount?) {
        guard outbox.account != account else { return }
        var state = outbox
        state.scope(to: account)
        _ = persist(state)
        outbox = state
        offers = nil
        resetDisplay()
        readOffers = .distantPast
    }

    private func resetDisplay() {
        snapshot = nil
        enteredRevision = nil
        lastPointAt = nil
        feedback = nil
        boundaryKeys.removeAll()
        discardEffectsOnRefresh = true
        clearCue()
        clearVictory()
    }

    private func persist(_ next: WatchOutbox) -> Bool {
        do {
            try storage.save(next)
            outbox = next
            return true
        } catch {
            feedback = "This watch could not save the pending action."
            return false
        }
    }

    private func reachedBoundary(delayed: Bool) {
        guard let snapshot, snapshot.result == nil, snapshot.competitionOpen else { return }
        let scores = score.map(\.score)
        guard ScoringRules.switchHands(scores, target: snapshot.target), boundaryKeys.insert(scores).inserted else { return }
        cueTask?.cancel()
        switchCue = true
        switchWaveAt = Date()
        cueTask = Task {
            if delayed { try? await Task.sleep(for: .milliseconds(260)) }
            guard !Task.isCancelled else { return }
            haptic(.notification)
            try? await Task.sleep(for: .milliseconds(delayed ? 560 : 820))
            guard !Task.isCancelled else { return }
            switchWaveAt = nil
            try? await Task.sleep(for: .milliseconds(2_180))
            if !Task.isCancelled { switchCue = false }
        }
    }

    private func clearCue() {
        cueTask?.cancel()
        switchCue = false
        switchWaveAt = nil
    }

    private func rearmBoundary() {
        let total = score.reduce(0) { $0 + $1.score }
        boundaryKeys = boundaryKeys.filter { $0.reduce(0, +) <= total }
    }

    private func showVictory() {
        victoryTask?.cancel()
        victoryAt = Date()
        victoryTask = Task {
            try? await Task.sleep(for: .milliseconds(120))
            guard !Task.isCancelled else { return }
            if victoryHaptics { haptic(.success) }
            try? await Task.sleep(for: .milliseconds(1_080))
            if !Task.isCancelled { victoryAt = nil }
        }
    }

    private func clearVictory() {
        victoryTask?.cancel()
        victoryAt = nil
    }

    private func haptic(_ type: WKHapticType) {
        if active { WKInterfaceDevice.current().play(type) }
    }
}

private struct WatchStorage {
    private let file = URL.applicationSupportDirectory.appendingPathComponent("WatchOutbox.json")

    func load() throws -> WatchOutbox {
        do { return try JSONDecoder().decode(WatchOutbox.self, from: Data(contentsOf: file)) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { return WatchOutbox() }
    }

    func save(_ value: WatchOutbox) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(value).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
