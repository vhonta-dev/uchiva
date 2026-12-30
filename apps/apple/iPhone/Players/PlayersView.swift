import SwiftUI
import UchivaCore

struct PlayersView: View {
    let directory: Directory
    let player: Player
    let openFriendStats: (Player) -> Void
    @Environment(\.locale) private var locale
    @State private var search = PlayerSearch()

    var body: some View {
        List {
            Section(localized("players.friends_and_requests", locale: locale)) {
                if let relationships = directory.relationships {
                    if relationships.isEmpty {
                        Text(localized("players.no_friends_yet", locale: locale)).foregroundStyle(UchivaColor.mutedText)
                    }
                    ForEach(relationships) { saved in
                        playerRow(saved.player, status: saved.status)
                    }
                } else if let problem = directory.relationshipProblem {
                    Text(problem).foregroundStyle(UchivaColor.mutedText)
                    Button(localized("players.retry_relationships", locale: locale)) {
                        Task { await directory.load() }
                    }
                } else {
                    ProgressView(localized("players.loading_relationships", locale: locale))
                }
            }
            Section {
                PlayerSearchField(search: search, directory: directory)
                let request = search.request(viewer: directory.session.scope)
                if case .success(let players) = search.result(for: request) {
                    let knownIds = Set((directory.relationships ?? []).map(\.playerId))
                    let matches = players.filter { !knownIds.contains($0.id) }
                    ForEach(matches) { listed in playerRow(listed, status: nil) }
                    if !players.isEmpty && matches.isEmpty {
                        Text(localized("players.matching_in_relationships", locale: locale))
                            .foregroundStyle(UchivaColor.mutedText)
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .disabled(directory.saving)
        .task { await directory.load() }
        .refreshable { await directory.load() }
    }

    @ViewBuilder
    private func playerRow(_ listed: Player, status: FriendshipStatus?) -> some View {
        if status == .friends {
            Button {
                openFriendStats(listed)
            } label: {
                HStack(spacing: 12) {
                    PlayerAvatar(player: listed, directory: directory)
                    Text(listed.displayName).foregroundStyle(UchivaColor.text)
                    Spacer()
                    Text(localized("players.friends", locale: locale)).foregroundStyle(UchivaColor.openFg)
                }
            }
            .listRowBackground(UchivaColor.card)
        } else {
            HStack(spacing: 12) {
                PlayerAvatar(player: listed, directory: directory)
                Text(listed.displayName).foregroundStyle(UchivaColor.text)
                Spacer()
                relationship(listed, status: status)
            }
            .listRowBackground(UchivaColor.card)
        }
    }

    @ViewBuilder private func relationship(_ listed: Player, status: FriendshipStatus?) -> some View {
        switch status {
        case .incoming:
            Button(localized("players.accept", locale: locale)) {
                Task { await directory.connect(listed, accept: true) }
            }
            .buttonStyle(.borderless)
            .accessibilityLabel(localized("players.accept_a11y \(listed.displayName)", locale: locale))
        case .outgoing:
            Text(localized("players.requested", locale: locale)).foregroundStyle(UchivaColor.mutedText)
        case .friends:
            Text(localized("players.friends", locale: locale)).foregroundStyle(UchivaColor.openFg)
        case nil:
            Button(localized("players.add_friend", locale: locale)) {
                Task { await directory.connect(listed, accept: false) }
            }
            .buttonStyle(.borderless)
            .accessibilityLabel(localized("players.add_friend_a11y \(listed.displayName)", locale: locale))
        }
    }
}

struct PlayerAvatar: View {
    let player: Player
    let directory: Directory
    var size: CGFloat = 38
    var tintIndex: Int? = nil
    @State private var loaded: (Directory.AvatarRequest, UIImage)?

    var body: some View {
        let request = directory.avatarRequest(for: player)
        let displayImage = loaded?.0 == request ? loaded?.1 : nil
        let bg = tintIndex.map { UchivaColor.playerTint($0) } ?? UchivaColor.secondary
        let fg: Color = switch tintIndex {
        case 0: UchivaColor.chartFirst
        case 1: UchivaColor.chartSecond
        default: UchivaColor.text
        }
        ZStack {
            Circle().fill(bg)
            if let displayImage {
                Image(uiImage: displayImage).resizable().scaledToFill()
            } else {
                Text(String(player.displayName.prefix(1)).uppercased())
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(fg)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(UchivaColor.border.opacity(0.6), lineWidth: 1))
        .accessibilityHidden(true)
        .task(id: request) {
            loaded = nil
            if let request, let image = await directory.avatarImage(request), !Task.isCancelled {
                loaded = (request, image)
            }
        }
    }
}
