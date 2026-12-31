import ImageIO
import PhotosUI
import SwiftUI
import UchivaCore

struct ProfileView: View {
    let session: SessionStore
    let player: Player
    let directory: Directory
    let stats: ProfileStatsStore
    let localeStore: LocaleStore
    let onEdit: () -> Void
    let openHeadToHead: (Player?) -> Void
    let openPlayers: () -> Void
    @Environment(\.locale) private var locale
    @State private var liveActivityMode = LiveActivityManager.shared.mode
    @State private var confirmSignOut = false

    private var acceptedFriends: [Friendship] {
        (directory.relationships ?? [])
            .filter { $0.status == .friends }
            .sorted { $0.displayName.localizedCaseInsensitiveCompare($1.displayName) == .orderedAscending }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                identityCard
                statisticsSection
                friendsSection
                settingsSection
                accountSection
                signOutButton
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 32)
        }
        .background(UchivaColor.panel)
        .onAppear { liveActivityMode = LiveActivityManager.shared.mode }
        .alert(localized("profile.sign_out_confirm_title", locale: locale), isPresented: $confirmSignOut) {
            Button(localized("common.cancel", locale: locale), role: .cancel) { }
            Button(localized("menu.sign_out", locale: locale), role: .destructive) {
                Task { await session.signOut() }
            }
        } message: {
            Text(localized("profile.sign_out_confirm_body", locale: locale))
        }
        .task {
            async let loadFriends: Void = directory.load()
            await stats.load()
            await loadFriends
        }
        .refreshable {
            async let loadFriends: Void = directory.load()
            await stats.load()
            await loadFriends
        }
    }

    private var identityCard: some View {
        Button(action: onEdit) {
            HStack(spacing: 14) {
                PlayerAvatar(player: player, directory: directory, size: 54, tintIndex: 0)
                VStack(alignment: .leading, spacing: 2) {
                    Text(player.displayName)
                        .font(UchivaFont.subheading(18, relativeTo: .headline))
                        .foregroundStyle(UchivaColor.text)
                        .lineLimit(1)
                    Text(localized("profile.sport_label", locale: locale))
                        .font(.subheadline)
                        .foregroundStyle(UchivaColor.mutedText)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(UchivaColor.mutedText)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(UchivaColor.border, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(localized("profile.edit", locale: locale))
    }

    private var statisticsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(localized("profile.stats_heading", locale: locale))
                    .font(UchivaFont.subheading(16, relativeTo: .headline))
                    .foregroundStyle(UchivaColor.mutedText)
                Spacer()
                Button {
                    openHeadToHead(nil)
                } label: {
                    HStack(spacing: 4) {
                        Text(localized("profile.head_to_head", locale: locale))
                        Image(systemName: "chevron.right").font(.caption2.weight(.bold))
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(UchivaColor.action)
                }
                .buttonStyle(.plain)
            }

            VStack(spacing: 0) {
                if stats.loading && stats.summary == nil {
                    ProgressView(localized("profile.loading_stats", locale: locale))
                        .frame(maxWidth: .infinity)
                        .padding(20)
                } else if let error = stats.lastError, stats.summary == nil {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(localizedErrorText(error, locale: locale))
                            .font(.subheadline)
                            .foregroundStyle(UchivaColor.mutedText)
                        Button(localized("common.retry", locale: locale)) {
                            Task { await stats.load() }
                        }
                        .tint(UchivaColor.action)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                } else if let summary = stats.summary {
                    statsCardContent(summary)
                }
            }
            .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(UchivaColor.border, lineWidth: 1)
            )
        }
    }

    @ViewBuilder
    private func statsCardContent(_ summary: ProfileStatsSummary) -> some View {
        let winRateText: String = {
            guard let rate = summary.winRate else { return "—" }
            return rate.formatted(
                FloatingPointFormatStyle<Double>.Percent().precision(.fractionLength(0)).locale(locale)
            )
        }()
        let streakText: String = {
            guard let streak = summary.currentStreak else { return "—" }
            return streak.isWin
                ? localized("profile.streak_wins \(streak.count)", locale: locale)
                : localized("profile.streak_losses \(streak.count)", locale: locale)
        }()

        HStack(spacing: 0) {
            kpiColumn(value: "\(summary.wins)", label: localized("profile.wins", locale: locale))
            Divider().frame(height: 36).overlay(UchivaColor.border)
            kpiColumn(value: "\(summary.losses)", label: localized("profile.losses", locale: locale))
            Divider().frame(height: 36).overlay(UchivaColor.border)
            kpiColumn(value: winRateText, label: localized("profile.win_rate", locale: locale))
        }
        .padding(.vertical, 16)

        Divider().overlay(UchivaColor.border)

        HStack {
            Text(localized("profile.current_streak", locale: locale))
                .font(.subheadline)
                .foregroundStyle(UchivaColor.mutedText)
            Spacer()
            Text(streakText)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(UchivaColor.text)
                .monospacedDigit()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 13)

        Divider().overlay(UchivaColor.border)

        HStack {
            Text(localized("stats.recent_form", locale: locale))
                .font(.subheadline)
                .foregroundStyle(UchivaColor.mutedText)
            Spacer()
            if summary.recentForm.isEmpty {
                Text("—")
                    .font(.subheadline)
                    .foregroundStyle(UchivaColor.mutedText)
            } else {
                HStack(spacing: 6) {
                    ForEach(Array(summary.recentForm.prefix(5).enumerated()), id: \.offset) { _, outcome in
                        let won = outcome == "W"
                        Text(localized(won ? "stats.win_letter" : "stats.loss_letter", locale: locale))
                            .font(.caption.weight(.bold))
                            .frame(width: 26, height: 26)
                            .foregroundStyle(won ? UchivaColor.openFg : UchivaColor.abandonedFg)
                            .background(
                                won ? UchivaColor.openBg : UchivaColor.abandonedBg,
                                in: RoundedRectangle(cornerRadius: 7, style: .continuous)
                            )
                            .accessibilityLabel(localized(won ? "stats.win" : "stats.loss", locale: locale))
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel(localized("stats.recent_results_a11y", locale: locale))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 13)
    }

    private func kpiColumn(value: String, label: String) -> some View {
        VStack(spacing: 3) {
            Text(value)
                .font(.title3.weight(.bold))
                .foregroundStyle(UchivaColor.text)
                .monospacedDigit()
            Text(label)
                .font(.caption)
                .foregroundStyle(UchivaColor.mutedText)
        }
        .frame(maxWidth: .infinity)
    }

    private var friendsSection: some View {
        let preview = Array(acceptedFriends.prefix(2))
        let remaining = Array(acceptedFriends.dropFirst(2))

        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(localized("profile.friends_heading", locale: locale))
                    .font(UchivaFont.subheading(16, relativeTo: .headline))
                    .foregroundStyle(UchivaColor.mutedText)
                Spacer()
                if !acceptedFriends.isEmpty {
                    Button(localized("profile.see_all \(acceptedFriends.count)", locale: locale)) {
                        openPlayers()
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(UchivaColor.action)
                    .buttonStyle(.plain)
                }
            }

            VStack(spacing: 0) {
                if let problem = directory.relationshipProblem, directory.relationships == nil {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(problem)
                            .font(.subheadline)
                            .foregroundStyle(UchivaColor.mutedText)
                        Button(localized("players.retry_relationships", locale: locale)) {
                            Task { await directory.load() }
                        }
                        .tint(UchivaColor.action)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                } else if directory.relationships == nil {
                    ProgressView(localized("players.loading_relationships", locale: locale))
                        .frame(maxWidth: .infinity)
                        .padding(20)
                } else if acceptedFriends.isEmpty {
                    HStack {
                        Text(localized("profile.no_friends_yet", locale: locale))
                            .font(.subheadline)
                            .foregroundStyle(UchivaColor.mutedText)
                        Spacer()
                        Button(localized("profile.find_friends", locale: locale)) {
                            openPlayers()
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(UchivaColor.action)
                        .buttonStyle(.plain)
                    }
                    .padding(16)
                } else {
                    ForEach(Array(preview.enumerated()), id: \.element.id) { index, friend in
                        if index > 0 {
                            Divider().overlay(UchivaColor.border)
                        }
                        Button {
                            openHeadToHead(friend.player)
                        } label: {
                            HStack(spacing: 12) {
                                PlayerAvatar(player: friend.player, directory: directory, size: 40)
                                Text(friend.displayName)
                                    .font(.body.weight(.medium))
                                    .foregroundStyle(UchivaColor.text)
                                    .lineLimit(1)
                                Spacer()
                                Text(localized("players.friends", locale: locale))
                                    .font(.subheadline)
                                    .foregroundStyle(UchivaColor.mutedText)
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }

                    if !remaining.isEmpty {
                        Divider().overlay(UchivaColor.border)
                        Button(action: openPlayers) {
                            HStack(spacing: 10) {
                                HStack(spacing: -8) {
                                    ForEach(Array(remaining.prefix(3))) { friend in
                                        PlayerAvatar(player: friend.player, directory: directory, size: 26)
                                            .overlay(Circle().stroke(UchivaColor.card, lineWidth: 2))
                                    }
                                }
                                Text(localized("profile.other_friends \(remaining.count)", locale: locale))
                                    .font(.subheadline)
                                    .foregroundStyle(UchivaColor.mutedText)
                                Spacer()
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(UchivaColor.border, lineWidth: 1)
            )
        }
    }

    private var settingsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(localized("profile.settings_heading", locale: locale))
                .font(UchivaFont.subheading(16, relativeTo: .headline))
                .foregroundStyle(UchivaColor.mutedText)

            VStack(spacing: 0) {
                Menu {
                    LanguageMenuOptions(localeStore: localeStore)
                } label: {
                    HStack(spacing: 12) {
                        Text(localized("language.title", locale: locale))
                            .font(.body)
                            .foregroundStyle(UchivaColor.text)
                        Spacer()
                        Text("\(localeStore.currentFlag) \(localeStore.effectiveLanguage.nativeName)")
                            .font(.subheadline)
                            .foregroundStyle(UchivaColor.mutedText)
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(UchivaColor.mutedText)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                Divider().overlay(UchivaColor.border)

                Menu {
                    ForEach(LiveActivityMode.allCases) { mode in
                        Button {
                            liveActivityMode = mode
                            LiveActivityManager.shared.setMode(mode)
                        } label: {
                            if liveActivityMode == mode {
                                Label(mode.localizedTitle(locale: locale), systemImage: "checkmark")
                            } else {
                                Text(mode.localizedTitle(locale: locale))
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 12) {
                        Text(localized("menu.live_activities", locale: locale))
                            .font(.body)
                            .foregroundStyle(UchivaColor.text)
                        Spacer()
                        Text(liveActivityMode.localizedTitle(locale: locale))
                            .font(.subheadline)
                            .foregroundStyle(UchivaColor.mutedText)
                            .lineLimit(1)
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(UchivaColor.mutedText)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(UchivaColor.border, lineWidth: 1)
            )
        }
    }

    private var accountSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(localized("profile.account_heading", locale: locale))
                .font(UchivaFont.subheading(16, relativeTo: .headline))
                .foregroundStyle(UchivaColor.mutedText)

            VStack(spacing: 0) {
                if let privacy = try? session.api.url("/privacy") {
                    Link(destination: privacy) {
                        HStack(spacing: 12) {
                            Text(localized("link.privacy", locale: locale))
                                .font(.body)
                                .foregroundStyle(UchivaColor.text)
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(UchivaColor.mutedText)
                                .accessibilityHidden(true)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }

                if let deletion = try? session.api.url("/delete-account") {
                    Divider().overlay(UchivaColor.border)
                    Link(destination: deletion) {
                        HStack(spacing: 12) {
                            Text(localized("link.delete_account", locale: locale))
                                .font(.body)
                                .foregroundStyle(.red)
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(UchivaColor.mutedText)
                                .accessibilityHidden(true)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(UchivaColor.border, lineWidth: 1)
            )
        }
    }

    private var signOutButton: some View {
        Button(role: .destructive) {
            confirmSignOut = true
        } label: {
            Text(localized("menu.sign_out", locale: locale))
                .font(.body.weight(.semibold))
                .foregroundStyle(.red)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .stroke(UchivaColor.border, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
        .disabled(session.busy)
    }
}

struct EditProfileSheet: View {
    let player: Player
    let directory: Directory
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var displayName = ""
    @State private var photo: PhotosPickerItem?
    @State private var crop: ProfileCropSource?
    @State private var photoOpenFailed = false
    @State private var confirmRemove = false

    var body: some View {
        NavigationStack {
            List {
                Section(localized("players.your_profile", locale: locale)) {
                    HStack(spacing: 12) {
                        PlayerAvatar(player: player, directory: directory, size: 52, tintIndex: 0)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(player.displayName)
                                .font(UchivaFont.subheading(16, relativeTo: .headline))
                                .foregroundStyle(UchivaColor.text)
                            PhotosPicker(selection: $photo, matching: .images) {
                                Text(localized("players.choose_photo", locale: locale))
                            }
                        }
                        Spacer()
                        if directory.selfHasPhoto {
                            Button(localized("players.remove_photo", locale: locale), role: .destructive) {
                                confirmRemove = true
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                    .listRowBackground(UchivaColor.card)

                    TextField(localized("signin.register.display_name", locale: locale), text: $displayName)
                        .textContentType(.nickname)
                        .listRowBackground(UchivaColor.card)

                    Button(localized("players.save_name", locale: locale)) {
                        Task {
                            await directory.rename(displayName)
                            if directory.problem == nil { dismiss() }
                        }
                    }
                    .disabled(displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || displayName == player.displayName)
                    .listRowBackground(UchivaColor.card)

                    if let problem = (photoOpenFailed ? localized("players.photo_open_failed", locale: locale) : nil) ?? directory.problem {
                        Text(problem)
                            .font(.footnote)
                            .foregroundStyle(UchivaColor.mutedText)
                            .listRowBackground(UchivaColor.card)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(UchivaColor.panel)
            .disabled(directory.saving)
            .navigationTitle(localized("profile.edit", locale: locale))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(localized("common.cancel", locale: locale)) { dismiss() }
                }
            }
            .task { displayName = player.displayName }
            .task(id: photo) {
                guard let photo else { return }
                photoOpenFailed = false
                do {
                    guard let data = try await photo.loadTransferable(type: Data.self),
                          let image = ProfileCropSource.downsample(data)
                    else { throw CocoaError(.fileReadCorruptFile) }
                    guard !Task.isCancelled else { return }
                    crop = ProfileCropSource(image: image)
                } catch {
                    if !Task.isCancelled { photoOpenFailed = true }
                }
            }
            .sheet(item: $crop, onDismiss: { photo = nil }) { selection in
                ProfileAvatarCrop(image: selection.image) { data in
                    crop = nil
                    Task { await directory.setAvatar(data) }
                }
            }
            .confirmationDialog(localized("players.remove_photo_confirm", locale: locale), isPresented: $confirmRemove) {
                Button(localized("players.remove_photo", locale: locale), role: .destructive) {
                    Task { await directory.setAvatar(nil) }
                }
            }
        }
    }
}

private struct ProfileCropSource: Identifiable {
    let id = UUID()
    let image: UIImage

    static func downsample(_ data: Data) -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 2048,
              ] as CFDictionary)
        else { return nil }
        return UIImage(cgImage: image)
    }
}

private struct ProfileAvatarCrop: View {
    let image: UIImage
    let save: (Data) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var zoom = 1.0
    @State private var offset = CGSize.zero
    @GestureState private var drag = CGSize.zero

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    GeometryReader { geometry in
                        let side = geometry.size.width
                        let rect = rectangle(side, shift: CGSize(width: offset.width + drag.width, height: offset.height + drag.height))
                        Image(uiImage: image)
                            .resizable()
                            .frame(width: rect.width, height: rect.height)
                            .position(x: rect.midX, y: rect.midY)
                            .frame(width: side, height: side)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .gesture(DragGesture()
                                .updating($drag) { value, state, _ in
                                    state = CGSize(width: value.translation.width / side, height: value.translation.height / side)
                                }
                                .onEnded { value in
                                    let shift = CGSize(width: offset.width + value.translation.width / side,
                                                       height: offset.height + value.translation.height / side)
                                    let image = rectangle(1, shift: shift)
                                    offset = CGSize(width: image.midX - 0.5, height: image.midY - 0.5)
                                })
                            .accessibilityLabel(localized("players.photo_crop_a11y", locale: locale))
                    }
                    .aspectRatio(1, contentMode: .fit)
                    Slider(value: $zoom, in: 1...3) { Text(localized("players.zoom", locale: locale)) }
                    Button(localized("players.center_photo", locale: locale)) { offset = .zero }
                }
                .padding()
            }
            .navigationTitle(localized("players.crop_photo", locale: locale))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(localized("common.cancel", locale: locale)) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(localized("common.save", locale: locale)) {
                        let format = UIGraphicsImageRendererFormat()
                        format.scale = 1
                        format.opaque = true
                        let renderer = UIGraphicsImageRenderer(size: CGSize(width: 512, height: 512), format: format)
                        let data = renderer.jpegData(withCompressionQuality: 0.88) { _ in
                            image.draw(in: rectangle(512, shift: offset))
                        }
                        save(data)
                    }
                }
            }
        }
    }

    private func rectangle(_ side: CGFloat, shift: CGSize) -> CGRect {
        let scale = side * zoom / min(image.size.width, image.size.height)
        let width = image.size.width * scale
        let height = image.size.height * scale
        let insetX = max(0, (width - side) / 2)
        let insetY = max(0, (height - side) / 2)
        let x = min(insetX, max(-insetX, shift.width * side))
        let y = min(insetY, max(-insetY, shift.height * side))
        return CGRect(x: -insetX + x, y: -insetY + y, width: width, height: height)
    }
}
