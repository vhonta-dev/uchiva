import SwiftUI
import UchivaCore

@main
struct UchivaApp: App {
    @State private var session = SessionStore.configured()

    var body: some Scene {
        WindowGroup {
            if let session {
                PhoneShell(session: session)
                    .tint(Color(uchiva: UchivaTokens.action))
            } else {
                ContentUnavailableView(
                    "Uchiva unavailable", systemImage: "exclamationmark.triangle",
                    description: Text("Configure a valid HTTPS server in the app’s build settings.")
                )
            }
        }
    }
}

private struct PhoneShell: View {
    let session: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @State private var displayName = ""

    var body: some View {
        VStack(spacing: 0) {
            header
            if session.busy { ProgressView().progressViewStyle(.linear).accessibilityLabel("Loading") }
            if let message = session.message {
                Text(message)
                    .font(.callout)
                    .foregroundStyle(Color(uchiva: UchivaTokens.text))
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let player = session.player {
                VStack(spacing: 8) {
                    Text(player.displayName).font(.title2.weight(.semibold))
                    Text("Signed in").foregroundStyle(Color(uchiva: UchivaTokens.mutedText))
                }
                .frame(maxHeight: .infinity)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if let registration = session.registration {
                            Text("Create your player profile").font(.title2.weight(.semibold))
                            Text(registration.email).foregroundStyle(Color(uchiva: UchivaTokens.mutedText))
                            TextField("Display name", text: $displayName)
                                .textFieldStyle(.roundedBorder)
                                .textContentType(.nickname)
                            Button("Create profile") { Task { await session.register(displayName) } }
                                .buttonStyle(.borderedProminent)
                                .disabled(displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                            Button("Cancel", role: .cancel) { Task { await session.signOut() } }
                        } else {
                            Button("Sign in") { Task { await session.signIn() } }
                                .buttonStyle(.borderedProminent)
                        }
                        if let privacy = try? session.api.url("/privacy") {
                            Link("Privacy policy", destination: privacy)
                                .font(.footnote)
                        }
                    }
                    .frame(maxWidth: 420)
                    .frame(maxWidth: .infinity)
                    .padding(24)
                }
                .disabled(session.busy)
            }
        }
        .background(Color(uchiva: UchivaTokens.panel))
        .foregroundStyle(Color(uchiva: UchivaTokens.text))
        .preferredColorScheme(.light)
        .task(id: scenePhase) {
            if scenePhase == .active { await session.restore() }
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Image("UchivaMark").resizable().scaledToFit().frame(width: 32, height: 32).accessibilityHidden(true)
            Text("Uchiva").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Spacer()
            if session.player != nil {
                Menu {
                    if let deletion = try? session.api.url("/delete-account") {
                        Link("Delete account", destination: deletion)
                    }
                    if let privacy = try? session.api.url("/privacy") {
                        Link("Privacy policy", destination: privacy)
                    }
                    Button("Sign out", role: .destructive) { Task { await session.signOut() } }
                } label: {
                    Image(systemName: "line.3.horizontal")
                        .frame(width: 44, height: 44)
                        .accessibilityLabel("Navigation menu")
                }
                .disabled(session.busy)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
        .background(Color(uchiva: UchivaTokens.header).ignoresSafeArea(edges: .top))
    }
}
