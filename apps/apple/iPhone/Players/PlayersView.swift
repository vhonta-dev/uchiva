import ImageIO
import PhotosUI
import SwiftUI
import UchivaCore

struct PlayersView: View {
    let directory: Directory
    let player: Player
    @State private var search = PlayerSearch()
    @State private var displayName = ""
    @State private var photo: PhotosPickerItem?
    @State private var crop: CropSource?
    @State private var photoProblem: String?
    @State private var confirmRemove = false

    var body: some View {
        List {
            Section("Your profile") {
                HStack(spacing: 12) {
                    PlayerAvatar(player: player, directory: directory, size: 52, tintIndex: 0)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(player.displayName)
                            .font(UchivaFont.subheading(16, relativeTo: .headline))
                            .foregroundStyle(UchivaColor.text)
                        PhotosPicker(selection: $photo, matching: .images) { Text("Choose photo") }
                    }
                    Spacer()
                    if directory.selfHasPhoto {
                        Button("Remove photo", role: .destructive) { confirmRemove = true }
                            .buttonStyle(.borderless)
                    }
                }
                .listRowBackground(UchivaColor.card)
                TextField("Display name", text: $displayName)
                    .textContentType(.nickname)
                    .listRowBackground(UchivaColor.card)
                Button("Save name") { Task { await directory.rename(displayName) } }
                    .disabled(displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || displayName == player.displayName)
                    .listRowBackground(UchivaColor.card)
                if let problem = photoProblem ?? directory.problem {
                    Text(problem).font(.footnote).foregroundStyle(UchivaColor.mutedText)
                        .listRowBackground(UchivaColor.card)
                }
            }
            Section("Friends and requests") {
                if let relationships = directory.relationships {
                    if relationships.isEmpty {
                        Text("No friends or requests yet.").foregroundStyle(UchivaColor.mutedText)
                    }
                    ForEach(relationships) { saved in
                        playerRow(saved.player, status: saved.status)
                    }
                } else if let problem = directory.relationshipProblem {
                    Text(problem).foregroundStyle(UchivaColor.mutedText)
                    Button("Retry relationships") { Task { await directory.load() } }
                } else {
                    ProgressView("Loading relationships")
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
                        Text("Matching players are in your relationships above.").foregroundStyle(UchivaColor.mutedText)
                    }
                }
            }

        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .disabled(directory.saving)
        .task {
            displayName = player.displayName
            await directory.load()
        }
        .refreshable { await directory.load() }
        .task(id: photo) {
            guard let photo else { return }
            photoProblem = nil
            do {
                guard let data = try await photo.loadTransferable(type: Data.self),
                      let image = CropSource.downsample(data)
                else { throw CocoaError(.fileReadCorruptFile) }
                guard !Task.isCancelled else { return }
                crop = CropSource(image: image)
            } catch {
                if !Task.isCancelled { photoProblem = "The photo could not be opened. Choose another image." }
            }
        }
        .sheet(item: $crop, onDismiss: { photo = nil }) { selection in
            AvatarCrop(image: selection.image) { data in
                crop = nil
                Task { await directory.setAvatar(data) }
            }
        }
        .confirmationDialog("Remove your profile photo?", isPresented: $confirmRemove) {
            Button("Remove photo", role: .destructive) { Task { await directory.setAvatar(nil) } }
        }
    }

    private func playerRow(_ listed: Player, status: FriendshipStatus?) -> some View {
        HStack(spacing: 12) {
            PlayerAvatar(player: listed, directory: directory)
            Text(listed.displayName).foregroundStyle(UchivaColor.text)
            Spacer()
            relationship(listed, status: status)
        }
        .listRowBackground(UchivaColor.card)
    }

    @ViewBuilder private func relationship(_ listed: Player, status: FriendshipStatus?) -> some View {
        switch status {
        case .incoming:
            Button("Accept") { Task { await directory.connect(listed, accept: true) } }
                .buttonStyle(.borderless)
                .accessibilityLabel("Accept friend request from \(listed.displayName)")
        case .outgoing:
            Text("Requested").foregroundStyle(UchivaColor.mutedText)
        case .friends:
            Text("Friends").foregroundStyle(UchivaColor.openFg)
        case nil:
            Button("Add friend") { Task { await directory.connect(listed, accept: false) } }
                .buttonStyle(.borderless)
                .accessibilityLabel("Add \(listed.displayName) as a friend")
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

private struct CropSource: Identifiable {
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

private struct AvatarCrop: View {
    let image: UIImage
    let save: (Data) -> Void
    @Environment(\.dismiss) private var dismiss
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
                            .accessibilityLabel("Photo crop")
                    }
                    .aspectRatio(1, contentMode: .fit)
                    Slider(value: $zoom, in: 1...3) { Text("Zoom") }
                    Button("Center photo") { offset = .zero }
                }
                .padding()
            }
            .navigationTitle("Crop photo")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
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
