package dev.vhonta.uchiva.mobile.data.players

internal data class Player(val id: String, val displayName: String, val avatarUrl: String? = null)

internal enum class FriendshipStatus(val value: String) {
    Incoming("incoming"),
    Outgoing("outgoing"),
    Friends("friends"),
}

internal data class Relationship(val playerId: String, val status: FriendshipStatus)
internal enum class ApprovalStatus(val value: String) {
    Pending("pending"), Approved("approved"), Rejected("rejected"), Suspended("suspended"),
}
internal data class Account(val email: String, val player: Player?, val approval: ApprovalStatus? = null)
internal data class ProfileUpdate(val displayName: String)
