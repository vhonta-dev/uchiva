package dev.vhonta.uchiva.wear.ui

import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.wear.R
import dev.vhonta.uchiva.wear.data.CommandPreferences
import dev.vhonta.uchiva.wear.data.InvitationPhone
import dev.vhonta.uchiva.wear.data.LegacyInvitation
import dev.vhonta.uchiva.wear.data.PendingWatchCommand
import dev.vhonta.uchiva.wear.data.PendingWatchCommandStore
import dev.vhonta.uchiva.wear.data.ScoreboardPhone
import dev.vhonta.uchiva.wear.ui.i18n.WatchUiText
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class MemoryPreferences : CommandPreferences {
    val values = mutableMapOf<String, String>()
    var failWrites = false

    override fun read(key: String) = values[key]

    override fun write(values: Map<String, String?>): Boolean {
        if (failWrites) return false
        values.forEach { (key, value) -> if (value == null) this.values.remove(key) else this.values[key] = value }
        return true
    }
}

// Each request waits until the test answers it, so the test controls the order of replies.
private class FakePhone : ScoreboardPhone {
    val requests = mutableListOf<Pair<String, JSONObject>>()
    private val answers = ArrayDeque<CompletableDeferred<JSONObject>>()

    override suspend fun find(preferred: String?) = "phone"

    override suspend fun request(phoneId: String, action: String, body: JSONObject): JSONObject {
        requests += action to body
        val answer = CompletableDeferred<JSONObject>()
        answers.addLast(answer)
        return answer.await()
    }

    override fun listen(onChanged: (String) -> Unit): () -> Unit = {}

    fun reply(json: JSONObject) = answers.removeFirst().complete(json)

    fun fail() = answers.removeFirst().completeExceptionally(IllegalStateException("Phone unreachable"))

    val sentActionIds get() = requests.filter { it.first == "command" }.map { it.second.getString("actionId") }
}

@OptIn(ExperimentalCoroutinesApi::class)
class PointQueueTest {
    private val wearer = UUID.randomUUID().toString()
    private val opponent = UUID.randomUUID().toString()
    private val game = WatchGame(wearer, UUID.randomUUID().toString(), UUID.randomUUID().toString())
    private val preferences = MemoryPreferences()
    private val phone = FakePhone()
    private val events = mutableListOf<PointQueueEvent>()

    private fun point(playerId: String = wearer) = PendingWatchCommand(
        "phone", WatchCommand(game, UUID.randomUUID().toString(), WatchCommandKind.Point, playerId),
    )

    private fun saved(point: PendingWatchCommand) =
        JSONObject().put("status", "saved").put("actionId", point.command.actionId)

    private fun snapshot(vararg committed: PendingWatchCommand) = WatchSnapshot(
        game, revision = 3,
        players = listOf(WatchPlayer(wearer, "Pat", 1), WatchPlayer(opponent, "Sam", 0)),
        result = null, organizer = true, canScore = true, historyVersion = 2, undo = null, redo = null,
        target = 11, recentActionIds = committed.map { it.command.actionId },
    )

    private fun TestScope.queue(paused: () -> Boolean = { false }) =
        PointQueue(backgroundScope, phone, PendingWatchCommandStore(preferences), paused) { events += it }

    @Test
    fun activeGameOffersReplaceRememberedGamesAndRemainAvailableWithoutAnInvitation() = runTest {
        val oldGame = game.copy(gameId = UUID.randomUUID().toString())
        val state = WatchScoreboardState(backgroundScope, phone, object : InvitationPhone {
            override suspend fun pending() = LegacyInvitation(null, null)
            override suspend fun open(phoneId: String, id: String) = "missing"
        }, PendingWatchCommandStore(preferences), object : ScoreboardCues {
            override fun point(side: ScoringSide, switchHands: Boolean) = Unit
            override fun switchHands() = Unit
            override fun rollback() = Unit
            override fun undo() = Unit
            override fun victory() = Unit
        }, clock = { testScheduler.currentTime })
        state.start()
        runCurrent()
        assertEquals("offers", phone.requests.last().first)
        val active = JSONObject().put("gameId", game.gameId).put("competitionId", game.competitionId)
            .put("competitionName", "Friday match").put("opponentName", "Alex")
            .put("ownScore", 8).put("opponentScore", 6)
        phone.reply(JSONObject().put("status", "ok").put("accountId", wearer)
            .put("created", oldGame.json()).put("activeGames", JSONArray().put(active)))
        runCurrent()
        assertNull(state.created)
        assertNull(state.invitation)
        assertEquals(game, state.activeGames?.single()?.game)
        state.select(game)
        runCurrent()
        assertEquals("snapshot", phone.requests.last().first)
        phone.reply(JSONObject().put("status", "ok").put("snapshot", snapshot().json()))
        runCurrent()
        assertEquals(game, state.liveGame)
        state.showOffers()
        runCurrent()
        phone.reply(JSONObject().put("status", "ok").put("accountId", wearer)
            .put("created", oldGame.json()).put("activeGames", JSONArray()))
        runCurrent()
        assertNull(state.created)
        assertTrue(state.activeGames?.isEmpty() == true)
        state.stop()
    }

    @Test
    fun celebratesOnlyANewConfirmedWinForTheWearer() = runTest {
        var celebrations = 0
        val state = WatchScoreboardState(backgroundScope, phone, object : InvitationPhone {
            override suspend fun pending() = LegacyInvitation(null, null)
            override suspend fun open(phoneId: String, id: String) = "missing"
        }, PendingWatchCommandStore(preferences), object : ScoreboardCues {
            override fun point(side: ScoringSide, switchHands: Boolean) = Unit
            override fun switchHands() = Unit
            override fun rollback() = Unit
            override fun undo() = Unit
            override fun victory() { celebrations++ }
        }, clock = { testScheduler.currentTime })
        state.start()
        runCurrent()
        phone.reply(JSONObject().put("status", "ok").put("accountId", wearer).put("created", game.json()))
        runCurrent()
        state.select(game)
        runCurrent()
        val live = snapshot().copy(players = listOf(WatchPlayer(wearer, "Pat", 10), WatchPlayer(opponent, "Sam", 6)))
        fun reply(saved: WatchSnapshot) {
            phone.reply(JSONObject().put("status", "ok").put("snapshot", saved.json()))
            runCurrent()
        }
        reply(live)
        assertFalse(state.victoryVisible)
        val win = live.copy(
            revision = 4, players = listOf(WatchPlayer(wearer, "Pat", 11), WatchPlayer(opponent, "Sam", 6)),
            result = "Pat wins", winnerId = wearer, canScore = false,
        )
        advanceTimeBy(20_000)
        runCurrent()
        reply(win)
        assertTrue(state.victoryVisible)
        advanceTimeBy(120)
        runCurrent()
        assertEquals(1, celebrations)
        advanceTimeBy(20_000)
        runCurrent()
        reply(win)
        assertFalse(state.victoryVisible)
        assertEquals(1, celebrations)
        assertFalse(win.copy(winnerId = opponent).confirmedWearerWin)
        assertFalse(win.copy(result = "Game abandoned", winnerId = null).confirmedWearerWin)
        assertTrue(win.copy(winnerId = null).confirmedWearerWin)
        state.stop()
    }

    @Test
    fun twoWatchClaimRoundTripsAndStopsProjectingAfterTheScoreOrModeChanges() {
        val saved = snapshot().copy(scoringMode = ScoringMode.TwoWatch, modeVersion = 1)
        val claim = point().command.copy(expectedSequence = 2, modeVersion = 1)
        assertEquals(claim, WatchCommand.read(claim.json()))
        assertEquals(2L, saved.withQueued(listOf(claim)).players.first().score)
        assertEquals(saved.players, saved.copy(historyVersion = 3).withQueued(listOf(claim)).players)
        assertEquals(saved.players, saved.copy(scoringMode = ScoringMode.Single, modeVersion = 2)
            .withQueued(listOf(claim)).players)
    }

    @Test
    fun sendsPointsInOrderWithTheirOriginalIds() = runTest {
        val queue = queue()
        queue.start()
        val points = List(3) { point() }
        points.forEach { assertTrue(queue.append(it)) }
        runCurrent()
        assertEquals(listOf(points[0].command.actionId), phone.sentActionIds)
        points.forEach { point ->
            phone.reply(saved(point))
            runCurrent()
        }
        assertEquals(points.map { it.command.actionId }, phone.sentActionIds)
        assertTrue(queue.points.isEmpty())
        assertEquals(3, events.count { it is PointQueueEvent.Saved })
    }

    @Test
    fun timeoutRetriesTheSameIdAfterBackoff() = runTest {
        val queue = queue()
        queue.start()
        val first = point()
        queue.append(first)
        runCurrent()
        phone.fail()
        runCurrent()
        assertTrue(queue.retrying)
        assertFalse(queue.removeLatestUnsent(queue.points.last()))
        val restored = queue()
        assertTrue(restored.points.single().attempted)
        assertFalse(restored.removeLatestUnsent(restored.points.single()))
        advanceTimeBy(999)
        assertEquals(1, phone.sentActionIds.size)
        advanceTimeBy(2)
        assertEquals(List(2) { first.command.actionId }, phone.sentActionIds)
        phone.reply(saved(first))
        runCurrent()
        assertFalse(queue.retrying)
        assertTrue(queue.points.isEmpty())
    }

    @Test
    fun readContainingTheInFlightPointDoesNotCountItTwice() = runTest {
        val queue = queue()
        queue.start()
        val first = point()
        val second = point()
        queue.append(first)
        queue.append(second)
        runCurrent()
        queue.confirm(game, snapshot(first).recentActionIds)
        assertEquals(listOf(second), queue.points)
        assertEquals(2, snapshot().withQueued(queue.points.map { it.command }).players.sumOf { it.score })
    }

    @Test
    fun rejectionDropsThatPointAndEveryLaterOne() = runTest {
        val queue = queue()
        queue.start()
        val points = List(3) { point() }
        points.forEach(queue::append)
        runCurrent()
        phone.reply(saved(points[0]))
        runCurrent()
        phone.reply(JSONObject().put("status", "rejected").put("code", "GAME_NOT_IN_PROGRESS").put("message", "This game is no longer in progress."))
        runCurrent()
        assertEquals("snapshot", phone.requests.last().first)
        phone.reply(JSONObject().put("status", "ok").put("snapshot", snapshot(points[0]).json()))
        runCurrent()
        assertTrue(queue.points.isEmpty())
        val rolledBack = events.last() as PointQueueEvent.RolledBack
        assertEquals(WatchUiText.Resource(R.string.error_game_not_in_progress), rolledBack.message)
        assertEquals(2, phone.sentActionIds.size)
    }

    @Test
    fun legacyRejectionWithoutCodeUsesLocalizedGenericFallback() = runTest {
        val queue = queue()
        queue.start()
        val first = point()
        queue.append(first)
        runCurrent()
        phone.reply(JSONObject().put("status", "rejected").put("message", "Some unrecognized English message"))
        runCurrent()
        phone.reply(JSONObject().put("status", "ok").put("snapshot", snapshot().json()))
        runCurrent()
        val rolledBack = events.last() as PointQueueEvent.RolledBack
        assertEquals(WatchUiText.Resource(R.string.error_point_not_saved), rolledBack.message)
    }

    @Test
    fun rejectedRetryOfACommittedPointCountsAsSaved() = runTest {
        val queue = queue()
        queue.start()
        val first = point()
        val second = point()
        queue.append(first)
        queue.append(second)
        runCurrent()
        phone.reply(JSONObject().put("status", "rejected").put("code", "NOT_GAME_ORGANIZER"))
        runCurrent()
        phone.reply(JSONObject().put("status", "ok").put("snapshot", snapshot(first).json()))
        runCurrent()
        assertTrue(events.single() is PointQueueEvent.Saved)
        assertEquals(listOf(first.command.actionId, second.command.actionId), phone.sentActionIds)
    }

    @Test
    fun undoRemovesOnlyAnUnsentPoint() = runTest {
        val queue = queue()
        queue.start()
        val first = point()
        queue.append(first)
        runCurrent()
        assertFalse(queue.removeLatestUnsent(queue.points.last()))
        val second = point(opponent)
        queue.append(second)
        assertTrue(queue.removeLatestUnsent(queue.points.last()))
        assertEquals(listOf(first.copy(attempted = true)), queue.points)
        phone.reply(saved(first))
        runCurrent()
        assertEquals(listOf(first.command.actionId), phone.sentActionIds)
    }

    @Test
    fun storageFailurePreventsLocalUndoAndFirstDelivery() = runTest {
        val queue = queue()
        val point = point()
        assertTrue(queue.append(point))
        preferences.failWrites = true
        assertFalse(queue.removeLatestUnsent(point))
        queue.start()
        runCurrent()
        assertEquals(listOf(point), queue.points)
        assertTrue(phone.requests.isEmpty())
        preferences.failWrites = false
        queue.retryNow()
        runCurrent()
        assertEquals(listOf(point.command.actionId), phone.sentActionIds)
    }

    @Test
    fun pausedSenderWaitsForCorrections() = runTest {
        var busy = true
        val queue = queue { busy }
        queue.start()
        queue.append(point())
        runCurrent()
        assertTrue(phone.requests.isEmpty())
        busy = false
        queue.wake()
        runCurrent()
        assertEquals(1, phone.sentActionIds.size)
    }

    @Test
    fun accountChangeClearsTheQueue() = runTest {
        val queue = queue()
        queue.start()
        queue.append(point())
        queue.append(point())
        runCurrent()
        phone.reply(JSONObject().put("status", "account_changed"))
        runCurrent()
        assertTrue(queue.points.isEmpty())
        assertTrue(events.single() is PointQueueEvent.AccountChanged)
        assertNull(preferences.values["queue"])
    }

    @Test
    fun queueSurvivesRestartAndMigratesTheOldPendingPoint() = runTest {
        val legacy = point()
        preferences.values["pending"] = JSONObject().put("phoneId", "phone").put("command", legacy.command.json()).toString()
        val restarted = PendingWatchCommandStore(preferences)
        assertEquals(listOf(legacy.copy(attempted = true)), restarted.loadQueue())
        assertNull(preferences.values["pending"])

        val queue = queue()
        val next = point()
        queue.append(next)
        assertEquals(listOf(legacy.copy(attempted = true), next), PendingWatchCommandStore(preferences).loadQueue())
    }

    @Test
    fun queueStopsAtItsCap() = runTest {
        val queue = queue { true }
        repeat(POINT_QUEUE_LIMIT) { assertTrue(queue.append(point())) }
        assertFalse(queue.append(point()))
        assertEquals(POINT_QUEUE_LIMIT, queue.points.size)
    }
}
