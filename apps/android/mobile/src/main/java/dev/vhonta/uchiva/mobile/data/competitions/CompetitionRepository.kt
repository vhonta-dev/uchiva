package dev.vhonta.uchiva.mobile.data.competitions

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class CompetitionRepository {
    suspend fun competitions(token: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).competitions() }

    suspend fun competition(token: String, id: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).competition(id) }

    suspend fun gameHistory(token: String, id: String, gameId: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).gameHistory(id, gameId) }

    suspend fun createCompetition(
        token: String,
        name: String,
        playerIds: List<String>,
        operatorIds: List<String>,
        guests: List<String>,
        strategy: FirstServeStrategy,
    ) = withContext(Dispatchers.IO) {
        CompetitionApiClient(token).createCompetition(name, playerIds, operatorIds, guests, strategy)
    }

    suspend fun joinAsOperator(token: String, id: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).joinAsOperator(id) }

    suspend fun leaveOperator(token: String, id: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).leaveOperator(id) }

    suspend fun addGuest(token: String, id: String, name: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).addGuest(id, name) }

    suspend fun addCompetitionGame(token: String, id: String, setup: CompetitionGameSetup) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).addCompetitionGame(id, setup) }

    suspend fun awardPoint(token: String, id: String, gameId: String, action: PointAction) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).awardPoint(id, gameId, action) }

    suspend fun correctGame(token: String, id: String, gameId: String, action: CorrectionAction) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).correctGame(id, gameId, action) }

    suspend fun takeOverScoring(token: String, id: String, gameId: String, modeVersion: Long? = null) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).takeOverScoring(id, gameId, modeVersion) }

    suspend fun changeScoringMode(token: String, id: String, gameId: String, action: ScoringModeAction) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).changeScoringMode(id, gameId, action) }

    suspend fun reportWatchReadiness(token: String, ready: Boolean) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).reportWatchReadiness(ready) }

    suspend fun watchReadiness(token: String, id: String, first: String, second: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).watchReadiness(id, first, second) }

    suspend fun rematch(token: String, id: String, gameId: String, action: RematchAction? = null) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).rematch(id, gameId, action) }

    suspend fun abandonGame(token: String, id: String, gameId: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).abandonGame(id, gameId) }

    suspend fun dismissGame(token: String, id: String, gameId: String, version: Long) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).dismissGame(id, gameId, version) }

    suspend fun endCompetition(token: String, id: String) =
        withContext(Dispatchers.IO) { CompetitionApiClient(token).endCompetition(id) }

    fun events(token: String, id: String) = competitionEvents(id, token)
}
