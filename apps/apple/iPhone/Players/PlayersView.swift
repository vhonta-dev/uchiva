import ImageIO
import PhotosUI
import SwiftUI
import UchivaCore

struct PlayersView: View {
    let directory: Directory
    let player: Player
    @State private var displayName = ""
    @State private var photo: PhotosPickerItem?
    @State private var crop: CropSource?
    @State private var photoProblem: String?
    @State private var confirmRemove = false

    var body: some View {
        List {
            Section("Your profile") {
                HStack(spacing: 12) {
                    PlayerAvatar(player: player, directory: directory, size: 52)
                    VStack(alignment: .leading) {
                        Text(player.displayName).font(.headline)
                        PhotosPicker(selection: $photo, matching: .images) { Text("Choose photo") }
                    }
                    Spacer()
                    if player.avatarUrl != nil {
                        Button("Remove photo", role: .destructive) { confirmRemove = true }
                            .buttonStyle(.borderless)
                    }
                }
                TextField("Display name", text: $displayName).textContentType(.nickname)
                Button("Save name") { Task { await directory.rename(displayName) } }
                    .disabled(displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || displayName == player.displayName)
                if let problem = photoProblem ?? directory.problem {
                    Text(problem).font(.footnote).foregroundStyle(.secondary)
                }
            }
            Section("Players") {
                if let players = directory.players {
                    ForEach(players.filter { $0.id != player.id }) { listed in
                        HStack(spacing: 12) {
                            PlayerAvatar(player: listed, directory: directory)
                            Text(listed.displayName)
                            Spacer()
                            relationship(listed)
                        }
                    }
                } else if directory.problem == nil {
                    ProgressView("Loading players")
                } else {
                    Button("Retry") { Task { await directory.load() } }
                }
            }
        }
        .disabled(directory.saving)
        .navigationTitle("Players")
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

    @ViewBuilder private func relationship(_ listed: Player) -> some View {
        switch directory.relationships[listed.id] {
        case .incoming:
            Button("Accept") { Task { await directory.connect(listed, accept: true) } }
                .buttonStyle(.borderless)
                .accessibilityLabel("Accept friend request from \(listed.displayName)")
        case .outgoing:
            Text("Requested").foregroundStyle(.secondary)
        case .friends:
            Text("Friends").foregroundStyle(.secondary)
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
    @State private var image: UIImage?

    var body: some View {
        let displayImage = image ?? player.avatarUrl.flatMap { directory.cachedAvatarImage($0) }
        ZStack {
            Circle().fill(Color(uchiva: UchivaTokens.secondary))
            if let displayImage {
                Image(uiImage: displayImage).resizable().scaledToFill()
            } else {
                Text(String(player.displayName.prefix(1)).uppercased())
                    .font(.subheadline.weight(.semibold))
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
        .task(id: player.avatarUrl) {
            guard let path = player.avatarUrl else {
                image = nil
                return
            }
            if let cached = directory.cachedAvatarImage(path) {
                image = cached
                return
            }
            image = nil
            if let loaded = try? await directory.avatarImage(path), !Task.isCancelled {
                image = loaded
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
