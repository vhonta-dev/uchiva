package dev.vhonta.uchiva.mobile.data.players

internal enum class RosterRole(val wireValue: String) {
    Player("player"),
    Operator("operator"),
    Guest("guest");

    companion object {
        fun read(value: String?) = entries.firstOrNull { it.wireValue == value } ?: Player
    }
}

internal data class Player(
    val id: String,
    val displayName: String,
    val role: RosterRole = RosterRole.Player,
) {
    val isCompetitor: Boolean get() = true
    val isGuest: Boolean get() = role == RosterRole.Guest
    val isOperator: Boolean get() = role == RosterRole.Operator
}

internal enum class FriendshipStatus(val value: String) {
    Incoming("incoming"),
    Outgoing("outgoing"),
    Friends("friends"),
}

internal data class Relationship(val playerId: String, val displayName: String, val status: FriendshipStatus) {
    val player get() = Player(playerId, displayName)
}
internal enum class ApprovalStatus(val value: String) {
    Pending("pending"), Approved("approved"), Rejected("rejected"), Suspended("suspended"),
}
internal data class Account(val email: String, val player: Player?, val approval: ApprovalStatus? = null)
internal data class ProfileUpdate(val displayName: String)
