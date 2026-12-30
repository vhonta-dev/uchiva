import Foundation
import Observation
import UchivaCore
import WatchKit

@MainActor
@Observable
final class WatchStore {
    private struct BufferedWakeTap {
        let beganAt: ContinuousClock.Instant
        let expectedHistoryVersion: Int
    }

    private let link = WatchLink()
    private let storage = WatchStorage()
    private(set) var outbox = WatchOutbox()
    private(set) var snapshot: WatchSnapshot?
    private(set) var offers: WatchOffers?
    private(set) var openCompetitions: [WatchCompetitionSetup] = []
    var rosterCompetitionId: String?
    private(set) var loadingSetup = false
    private(set) var startingMatch = false
    private(set) var status: WatchNotice?
    private(set) var feedback: WatchNotice?

    func statusText(locale: Locale) -> String? { status?.text(locale: locale) }
    func feedbackText(locale: Locale) -> String? { feedback?.text(locale: locale) }
    private(set) var switchCue = false
    private(set) var switchWaveAt: Date?
    private(set) var victoryAt: Date?
    private(set) var victoryHaptics = UserDefaults.standard.object(forKey: "victoryHaptics") as? Bool ?? true
    private(set) var lastPointAt: ContinuousClock.Instant?
    private(set) var active = false
    private(set) var reconcilingOnWake = false
    private(set) var lastFreshSyncAt: Date?
    private(set) var swipeForPoint = UserDefaults.standard.bool(forKey: "swipeForPoint")
    private(set) var swappedPlayers = false

    func toggleSwappedPlayers() {
        swappedPlayers.toggle()
    }

    var displayedPlayers: [WatchSnapshot.Score] {
        let players = score
        if snapshot?.isOperator == true {
            return swappedPlayers ? Array(players.reversed()) : players
        }
        if let wearer = players.first(where: { $0.id == outbox.account?.playerId }),
           let opponent = players.first(where: { $0.id != wearer.id }) {
            return [wearer, opponent]
        }
        return players
    }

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

    func competitionSetup(for competitionId: String) -> WatchCompetitionSetup? {
        openCompetitions.first { $0.competitionId == competitionId }
    }

    func openRoster(for competitionId: String) {
        rosterCompetitionId = competitionId
        feedback = nil
        Task { await refreshWatchSetup() }
    }

    func closeRoster() {
        rosterCompetitionId = nil
    }

    func startMatch(
        competitionId: String,
        opponent: WatchOpponentOption,
        target: Int,
        autoTwoWatch: Bool
    ) {
        guard !startingMatch, !opponent.inActiveGame, outbox.account != nil else { return }
        let mode: ScoringMode = (autoTwoWatch && opponent.twoWatchEligible) ? .twoWatch : .single
        let request = WatchCreateGameRequest(
            competitionId: competitionId,
            opponentId: opponent.id,
            target: target,
            scoringMode: mode
        )
        var state = outbox
        state.pendingCreateGame = request
        persist(state)
        feedback = nil
        Task { await deliverPendingCreateGame() }
    }

    @ObservationIgnored private var deliveringOutbox = false
    @ObservationIgnored private var refreshing = false
    @ObservationIgnored private var pendingRefresh = false
    @ObservationIgnored private var reachable = false
    @ObservationIgnored private var enteredRevision: Int?
    @ObservationIgnored private var discardEffectsOnRefresh = true
    @ObservationIgnored private var boundaryKeys = Set<[Int]>()
    @ObservationIgnored private var cueTask: Task<Void, Never>?
    @ObservationIgnored private var victoryTask: Task<Void, Never>?
    @ObservationIgnored private var wakeGuardTask: Task<Void, Never>?
    @ObservationIgnored private var bufferedWakeTap: BufferedWakeTap?
    @ObservationIgnored private var persistTask: Task<Bool, Never>?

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
        do { outbox = try WatchStorage.loadSync() }
        catch { status = .key("watch.error.read_saved_actions") }

        link.onHint = { [weak self] hint in
            guard let self else { return }
            self.handleHint(hint)
        }
        link.onReachability = { [weak self] in
            guard let self else { return }
            if !self.link.ready {
                self.reachable = false
                self.discardEffectsOnRefresh = true
            }
            self.kickRefresh()
        }
        link.activate()
    }

    private func handleHint(_ hint: WatchHint) {
        if hint.account != outbox.account {
            // A context can be delayed. Confirm the scope with the live phone before replacing account state.
            snapshot = nil
            offers = nil
            openCompetitions = []
            if active { kickRefresh() }
            return
        }
        if let account = outbox.account, let pushed = hint.snapshot, let selected,
           pushed.matches(selected, account: account) {
            // Apply pushed snapshots even while dimmed/wrist-down so Always-On & historyVersion stay fresh.
            apply(pushed, account: account, silent: !active)
            lastFreshSyncAt = Date()
            reachable = true
            status = nil
            if active, outbox.management != nil || !outbox.points.isEmpty {
                kickOutbox()
            }
            return
        }
        if let changed = hint.game, let selected,
           changed.competitionId == selected.competitionId,
           let hintRevision = hint.revision,
           hintRevision <= (snapshot?.revision ?? -1) {
            return
        }
        if active { kickRefresh() }
    }

    func run() async {
        active = true
        discardEffectsOnRefresh = true
        let needsWakeGuard = selected != nil && snapshot?.result == nil && (
            !reachable || lastFreshSyncAt.map { Date().timeIntervalSince($0) > 10 } ?? true
        )
        if needsWakeGuard {
            beginWakeGuard()
        }
        while !Task.isCancelled {
            await deliverPendingCreateGame()
            await refreshState()
            endWakeGuard(snapshotSettled: true)
            await deliverOutbox()
            // Rely on iPhone WatchHint snapshot pushes during active play; poll offers only on game selection.
            let interval: Duration = selected == nil ? .seconds(5) : .seconds(20)
            try? await Task.sleep(for: interval)
        }
    }

    func deactivate() {
        active = false
        discardEffectsOnRefresh = true
        cancelWakeGuard()
        clearCue()
        clearVictory()
    }

    func select(_ game: GameReference) {
        rosterCompetitionId = nil
        guard selected != game else { kickRefresh(); return }
        var state = outbox
        state.selected = game
        persist(state)
        swappedPlayers = false
        resetDisplay()
        kickRefresh()
    }

    func leave() {
        var state = outbox
        state.selected = nil
        persist(state)
        swappedPlayers = false
        resetDisplay()
        kickRefresh()
    }

    func point(wearer: Bool, beganAt: ContinuousClock.Instant) {
        guard let snapshot, !snapshot.isOperator, let account = outbox.account,
              let player = snapshot.players.first(where: { ($0.id == account.playerId) == wearer })
        else { return }
        if snapshot.twoWatch && !wearer { return }
        if snapshot.twoWatch && reconcilingOnWake && canInput {
            bufferedWakeTap = BufferedWakeTap(beganAt: beganAt, expectedHistoryVersion: snapshot.historyVersion)
            feedback = .key("watch.feedback.checking_latest_score")
            return
        }
        recordPoint(playerId: player.id, upwardHaptic: wearer, beganAt: beganAt)
    }

    func operatorPoint(top: Bool, beganAt: ContinuousClock.Instant) {
        guard let snapshot, snapshot.isOperator else { return }
        let ordered = displayedPlayers
        let index = top ? 0 : 1
        guard ordered.indices.contains(index) else { return }
        recordPoint(playerId: ordered[index].id, upwardHaptic: top, beganAt: beganAt)
    }

    private func recordPoint(playerId: String, upwardHaptic: Bool, beganAt: ContinuousClock.Instant) {
        guard canInput, let snapshot, let selected,
              lastPointAt.map({ $0.duration(to: beganAt) >= .seconds(1) }) ?? true
        else { return }
        let command = WatchCommand(
            action: .point, target: playerId, version: snapshot.twoWatch ? snapshot.historyVersion : nil,
            modeVersion: snapshot.modeVersion.flatMap { $0 > 0 ? $0 : nil }
        )
        var state = outbox
        guard state.append(.init(game: selected, command: command)) else { return }
        persist(state)
        lastPointAt = ContinuousClock().now
        feedback = nil
        haptic(upwardHaptic ? .directionUp : .directionDown)
        reachedBoundary(delayed: true)
        kickOutbox()
    }

    func hold() {
        guard canHold, let snapshot, let selected else { return }
        if let latest = outbox.points.last(where: { $0.game == selected }) {
            var state = outbox
            if state.removeUnsent(latest) {
                persist(state)
                clearCue()
                rearmBoundary()
                haptic(.success)
                feedback = .key("watch.feedback.rally_undone")
            } else {
                state.deferredUndo = latest
                persist(state)
                feedback = .key("watch.feedback.checking_last_point")
                kickOutbox()
            }
        } else if let target = snapshot.undo, target.isAwardPoint {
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
                    feedback = WatchNotice.fromReply(reply, fallback: .key("watch.feedback.invitation_failed"))
                    return
                }
                feedback = .key("watch.feedback.open_invitation_on_iphone")
            } catch {
                feedback = .key("watch.feedback.connect_iphone_invitation")
            }
        }
    }

    func kick() {
        kickRefresh()
    }

    private func beginWakeGuard() {
        wakeGuardTask?.cancel()
        reconcilingOnWake = true
        bufferedWakeTap = nil
        wakeGuardTask = Task {
            try? await Task.sleep(for: .milliseconds(1_200))
            if !Task.isCancelled {
                endWakeGuard(snapshotSettled: false)
            }
        }
    }

    private func endWakeGuard(snapshotSettled: Bool) {
        wakeGuardTask?.cancel()
        wakeGuardTask = nil
        let pendingTap = bufferedWakeTap
        bufferedWakeTap = nil
        reconcilingOnWake = false
        guard let pendingTap, active, let snapshot, snapshot.twoWatch else { return }
        if snapshotSettled && snapshot.historyVersion != pendingTap.expectedHistoryVersion {
            haptic(.click)
            feedback = .key("watch.feedback.score_updated")
        } else if let account = outbox.account,
                  let player = snapshot.players.first(where: { $0.id == account.playerId }) {
            recordPoint(playerId: player.id, upwardHaptic: true, beganAt: pendingTap.beganAt)
        }
    }

    private func cancelWakeGuard() {
        wakeGuardTask?.cancel()
        wakeGuardTask = nil
        bufferedWakeTap = nil
        reconcilingOnWake = false
    }

    private func kickOutbox() {
        guard active else { return }
        Task { await deliverOutbox() }
    }

    private func kickRefresh() {
        guard active else { return }
        Task {
            await deliverPendingCreateGame()
            await refreshState()
            await deliverOutbox()
        }
    }

    private func enqueue(_ command: WatchCommand) {
        guard let selected, pendingAction == nil else { return }
        var state = outbox
        if command.action == .scoringMode { state.deferredUndo = nil }
        state.management = QueuedWatchAction(game: selected, command: command)
        persist(state)
        feedback = nil
        kickOutbox()
    }

    private func refreshWatchSetup() async {
        guard active, link.ready else { return }
        loadingSetup = true
        defer { loadingSetup = false }
        do {
            let reply = try await link.request(WatchRequest(operation: .watchSetup, account: outbox.account))
            guard reply.status == .ok, let account = reply.account else {
                handleAccount(reply)
                return
            }
            setAccount(account)
            if let comps = reply.competitions {
                openCompetitions = comps
            }
        } catch { }
    }

    private func deliverPendingCreateGame() async {
        guard active, !startingMatch, let request = outbox.pendingCreateGame else { return }
        guard link.ready else {
            status = .key(link.hasCompanion ? "watch.status.waiting_for_iphone" : "watch.status.install_on_iphone")
            return
        }
        if outbox.account == nil { await refreshState() }
        guard let account = outbox.account else { return }
        startingMatch = true
        defer { startingMatch = false }
        do {
            guard await waitForPersistence() else { return }
            let reply = try await link.request(WatchRequest(operation: .createGame, account: account, createGame: request))
            guard outbox.account == account, outbox.pendingCreateGame?.actionId == request.actionId else {
                handleAccount(reply)
                return
            }
            switch reply.status {
            case .saved:
                guard let saved = reply.snapshot else { return }
                var state = outbox
                state.pendingCreateGame = nil
                state.selected = saved.game.reference
                persist(state)
                rosterCompetitionId = nil
                swappedPlayers = false
                resetDisplay()
                apply(saved, account: account, silent: false)
                lastFreshSyncAt = Date()
                haptic(.start)
            case .rejected, .missing:
                var state = outbox
                state.pendingCreateGame = nil
                persist(state)
                haptic(.failure)
                feedback = WatchNotice.fromReply(reply, fallback: .key("watch.feedback.could_not_start_match"))
                await refreshWatchSetup()
            default:
                handleAccount(reply)
                status = WatchNotice.fromReply(reply, fallback: .key("watch.status.checking_match_creation"))
            }
        } catch WatchLink.LinkError.incompatible {
            var state = outbox
            state.pendingCreateGame = nil
            persist(state)
            status = .key("watch.status.update_both_devices")
        } catch {
            if active {
                status = .key("watch.status.waiting_for_iphone")
                feedback = .key("watch.feedback.match_start_unconfirmed")
            }
        }
    }

    private func refreshState() async {
        guard active else { return }
        guard link.ready else {
            status = .key(link.hasCompanion ? "watch.status.waiting_for_iphone" : "watch.status.install_on_iphone")
            reachable = false
            return
        }
        if refreshing {
            pendingRefresh = true
            return
        }
        refreshing = true
        defer {
            refreshing = false
            if pendingRefresh, active {
                pendingRefresh = false
                kickRefresh()
            }
        }
        do {
            // Only read .offers when on the game-selection screen or before account discovery.
            if outbox.account == nil || selected == nil {
                try await refreshOffers()
            }
            guard let account = outbox.account else { return }
            if let selected {
                try await refreshSnapshot(selected, account: account)
            }
            reachable = true
            status = nil
        } catch WatchLink.LinkError.incompatible {
            snapshot = nil
            offers = nil
            openCompetitions = []
            status = .key("watch.status.update_both_devices")
        } catch {
            if active {
                status = .key("watch.status.waiting_for_iphone")
                reachable = false
                discardEffectsOnRefresh = true
            }
        }
    }

    private func refreshOffers() async throws {
        let reply = try await link.request(WatchRequest(operation: .offers))
        guard reply.status == .ok, let account = reply.account, let offers = reply.offers else {
            handleAccount(reply)
            status = WatchNotice.fromReply(reply, fallback: .key("watch.status.waiting_for_iphone"))
            return
        }
        setAccount(account)
        self.offers = offers
        if let open = offers.openCompetitions {
            openCompetitions = open
        }
        reachable = true
    }

    private func refreshSnapshot(_ selected: GameReference, account: WatchAccount) async throws {
        let reply = try await link.request(WatchRequest(operation: .snapshot, account: account, game: selected))
        if applyRead(reply, selected: selected, account: account) {
            lastFreshSyncAt = Date()
        }
    }

    private func deliverOutbox() async {
        guard active, !deliveringOutbox else { return }
        guard outbox.management != nil || !outbox.points.isEmpty else { return }
        guard link.ready else {
            status = .key(link.hasCompanion ? "watch.status.waiting_for_iphone" : "watch.status.install_on_iphone")
            reachable = false
            return
        }
        if outbox.account == nil {
            await refreshState()
        }
        guard let account = outbox.account else { return }
        deliveringOutbox = true
        defer { deliveringOutbox = false }
        do {
            guard await waitForPersistence() else { return }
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
            reachable = true
            status = nil
        } catch WatchLink.LinkError.incompatible {
            snapshot = nil
            offers = nil
            openCompetitions = []
            status = .key("watch.status.update_both_devices")
        } catch {
            if active {
                status = .key("watch.status.waiting_for_iphone")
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
            apply(saved, account: account, silent: !active)
            return true
        case .missing, .rejected:
            guard reply.account == account, outbox.account == account else { return false }
            discardUnavailable(selected, notice: WatchNotice.fromReply(reply, fallback: .key("watch.feedback.game_unavailable")))
            return true
        default:
            handleAccount(reply)
            status = WatchNotice.fromReply(reply, fallback: .key("watch.status.waiting_for_iphone"))
            return false
        }
    }

    private func discardUnavailable(_ game: GameReference, notice: WatchNotice?) {
        let isSelected = selected == game
        var state = outbox
        if isSelected { state.selected = nil }
        state.discardPoints(in: game)
        if state.management?.game == game { state.management = nil }
        if state.deferredUndo?.game == game { state.deferredUndo = nil }
        persist(state)
        if isSelected { resetDisplay() }
        feedback = notice ?? .key("watch.feedback.game_unavailable")
    }

    private func deliverPoint(_ head: QueuedWatchAction, account: WatchAccount) async throws -> Bool {
        var state = outbox
        guard let attempted = state.markFirstAttempted() else { return false }
        persist(state)
        guard await waitForPersistence() else { return false }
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
            persist(state)
            apply(saved, account: account, silent: false)
            lastFreshSyncAt = Date()
            return true
        case .missing:
            discardUnavailable(head.game, notice: WatchNotice.fromReply(reply, fallback: .key("watch.feedback.game_unavailable")))
            return true
        case .rejected:
            let notice = WatchNotice.fromReply(reply, fallback: .key("watch.feedback.point_not_saved"))
            let read = try await link.request(WatchRequest(operation: .snapshot, account: account, game: head.game))
            guard outbox.account == account else { return false }
            if let saved = read.snapshot, saved.matches(head.game, account: account), read.account == account {
                if saved.recentActionIds.contains(head.command.id) {
                    apply(saved, account: account, silent: false)
                    return outbox.points.first?.command.id != head.command.id
                }
                rollback(head.game, notice: notice)
                apply(saved, account: account, silent: false)
            } else if read.status == .missing || read.status == .rejected {
                discardUnavailable(head.game, notice: WatchNotice.fromReply(read, fallback: notice))
            } else {
                handleAccount(read)
                return false
            }
            return true
        default:
            handleAccount(reply)
            status = WatchNotice.fromReply(reply, fallback: .key("watch.status.waiting_confirm_score"))
            return false
        }
    }

    private func deliverManagement(_ pending: QueuedWatchAction, account: WatchAccount) async throws {
        if pending.attempted, pending.command.action == .takeover {
            let read = try await link.request(WatchRequest(operation: .snapshot, account: account, game: pending.game))
            if read.account == account, outbox.account == account, read.status == .missing || read.status == .rejected {
                discardUnavailable(pending.game, notice: WatchNotice.fromReply(read, fallback: .key("watch.feedback.game_unavailable")))
                return
            }
            guard let snapshot = read.snapshot, read.account == account, snapshot.matches(pending.game, account: account),
                  outbox.account == account else { handleAccount(read); return }
            completeManagement(
                pending,
                notice: .key(snapshot.organizerId == account.playerId && !snapshot.twoWatch
                    ? "watch.feedback.scoring_from_this_watch"
                    : "watch.feedback.takeover_unconfirmed")
            )
            apply(snapshot, account: account, silent: false)
            return
        }

        var state = outbox
        var attempted = pending
        attempted.attempted = true
        state.management = attempted
        persist(state)
        guard await waitForPersistence() else { return }
        let reply = try await link.request(WatchRequest(operation: .command, account: account, game: pending.game, command: pending.command))
        guard outbox.account == account, reply.account == account,
              outbox.management?.command.id == pending.command.id else { handleAccount(reply); return }
        switch reply.status {
        case .saved:
            guard reply.actionId == pending.command.id else { return }
            if pending.command.action == .scoringMode {
                guard let saved = reply.snapshot, saved.matches(pending.game, account: account) else { return }
                let notice: WatchNotice? = saved.scoringMode == .single ? .key("watch.feedback.check_pending_rally") : nil
                completeManagement(pending, notice: notice)
                apply(saved, account: account, silent: false)
                return
            }
            completeManagement(pending, notice: nil)
            if let saved = reply.snapshot, saved.matches(pending.game, account: account) {
                apply(saved, account: account, silent: false)
            }
            if pending.game == selected, pending.command.action == .rematch,
               let successor = reply.successor, successor.gameId != pending.game.gameId,
               UUID(uuidString: successor.gameId) != nil {
                select(GameReference(competitionId: pending.game.competitionId, gameId: successor.gameId))
            } else if pending.game == selected, pending.command.action == .finish {
                leave()
            }
        case .missing:
            discardUnavailable(pending.game, notice: WatchNotice.fromReply(reply, fallback: .key("watch.feedback.game_unavailable")))
        case .rejected:
            completeManagement(pending, notice: WatchNotice.fromReply(reply, fallback: .key("watch.feedback.action_not_saved")))
        default:
            handleAccount(reply)
            status = WatchNotice.fromReply(reply, fallback: .key("watch.status.checking_game_action"))
        }
    }

    private func completeManagement(_ action: QueuedWatchAction, notice: WatchNotice?) {
        var state = outbox
        guard state.management?.command.id == action.command.id else { return }
        state.management = nil
        persist(state)
        feedback = notice
        if notice == nil && action.command.action == .undo {
            clearCue()
            haptic(.success)
            feedback = .key("watch.feedback.rally_undone")
        }
    }

    private func apply(_ saved: WatchSnapshot, account: WatchAccount, silent: Bool) {
        let reference = saved.game.reference
        guard outbox.account == account, saved.matches(reference, account: account) else { return }
        if selected == reference, let current = snapshot, saved.revision < current.revision { return }

        var state = outbox
        state.confirm(game: reference, ids: Set(saved.recentActionIds))
        if let waiting = state.deferredUndo, waiting.game == reference,
           !state.points.contains(where: { $0.command.id == waiting.command.id }) {
            state.deferredUndo = nil
            if saved.undo?.targetId == waiting.command.id, saved.undo?.isAwardPoint == true,
               (waiting.command.modeVersion ?? 0) == (saved.modeVersion ?? 0), state.management == nil {
                state.management = QueuedWatchAction(
                    game: reference, command: .init(action: .undo, target: waiting.command.id, version: saved.historyVersion,
                                                   modeVersion: waiting.command.modeVersion)
                )
            } else {
                feedback = .key("watch.feedback.last_rally_cannot_undo")
            }
        }
        if state != outbox {
            persist(state)
            if state.management != nil && active { kickOutbox() }
        }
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
        if saved.result != nil || !saved.competitionOpen {
            clearCue()
            if active && previous?.result == nil && saved.competitionOpen {
                Task { await refreshWatchSetup() }
            }
        }
        let changed = score.map(\.score)
        if silent {
            clearVictory()
            clearCue()
            // Keep boundary tracking synced with silently applied scores so wrist-raise never replays old cues.
            if ScoringRules.switchHands(changed, target: saved.target) {
                boundaryKeys.insert(changed)
            }
            return
        }
        if !saved.confirmedWearerWin {
            clearVictory()
        } else if active, !discardEffectsOnRefresh, let previous, previous.result == nil,
                  saved.revision > previous.revision, saved.confirmedWearerWin {
            showVictory()
        }
        if changed.reduce(0, +) < before.reduce(0, +) {
            clearCue()
            rearmBoundary()
        }
        if !discardEffectsOnRefresh && previous != nil && changed.reduce(0, +) > before.reduce(0, +) {
            reachedBoundary(delayed: false)
        }
        discardEffectsOnRefresh = false
    }

    private func rollback(_ game: GameReference, notice: WatchNotice?) {
        var state = outbox
        state.discardPoints(in: game)
        if state.deferredUndo?.game == game { state.deferredUndo = nil }
        persist(state)
        clearCue()
        rearmBoundary()
        haptic(.failure)
        feedback = notice ?? .key("watch.feedback.point_not_saved")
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
        persist(state)
        offers = nil
        openCompetitions = []
        rosterCompetitionId = nil
        resetDisplay()
    }

    private func resetDisplay() {
        snapshot = nil
        enteredRevision = nil
        lastPointAt = nil
        lastFreshSyncAt = nil
        feedback = nil
        boundaryKeys.removeAll()
        discardEffectsOnRefresh = true
        cancelWakeGuard()
        clearCue()
        clearVictory()
    }

    private func persist(_ next: WatchOutbox) {
        outbox = next
        let previous = persistTask
        let storage = self.storage
        persistTask = Task {
            _ = await previous?.value
            do {
                try await storage.save(next)
                return true
            } catch {
                await MainActor.run { [weak self] in
                    self?.feedback = .key("watch.error.save_pending_action")
                }
                return false
            }
        }
    }

    private func waitForPersistence() async -> Bool {
        await persistTask?.value ?? true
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
            try? await Task.sleep(for: .milliseconds(delayed ? 1_240 : 1_500))
            guard !Task.isCancelled else { return }
            switchWaveAt = nil
            try? await Task.sleep(for: .milliseconds(1_500))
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
            try? await Task.sleep(for: .milliseconds(1_580))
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

private actor WatchStorage {
    private static let file = URL.applicationSupportDirectory.appendingPathComponent("WatchOutbox.json")

    nonisolated static func loadSync() throws -> WatchOutbox {
        do { return try JSONDecoder().decode(WatchOutbox.self, from: Data(contentsOf: file)) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { return WatchOutbox() }
    }

    func save(_ value: WatchOutbox) throws {
        try FileManager.default.createDirectory(at: Self.file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(value).write(to: Self.file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
