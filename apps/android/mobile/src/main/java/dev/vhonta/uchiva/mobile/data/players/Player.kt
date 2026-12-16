package dev.vhonta.uchiva.mobile.data.players

internal data class Player(val id: String, val displayName: String, val avatarUrl: String? = null)

internal enum class FriendshipStatus(val value: String) {
    Incoming("incoming"),
    Outgoing("outgoing"),
    Friends("friends"),
}

internal data class Relationship(val playerId: String, val status: FriendshipStatus)
internal data class Account(val email: String, val player: Player?, val aliases: List<String> = emptyList())
internal data class ProfileUpdate(val displayName: String? = null, val aliases: List<String>? = null)
