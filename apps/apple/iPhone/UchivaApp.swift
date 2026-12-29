import SwiftUI
import GoogleSignIn
import UchivaCore

@main
struct UchivaApp: App {
    @State private var session: SessionStore?
    @State private var bridge: PhoneWatchBridge?
    @State private var deepLinkGame: GameReference?

    init() {
        let session = SessionStore.configured()
        _session = State(initialValue: session)
        _bridge = State(initialValue: session.map { PhoneWatchBridge(session: $0) })
    }

    var body: some Scene {
        WindowGroup {
            if let session, let bridge {
                PhoneShell(session: session, bridge: bridge, deepLinkGame: $deepLinkGame)
                    .tint(UchivaColor.action)
                    .onOpenURL { url in
                        if let reference = parseGameDeepLink(url) {
                            deepLinkGame = reference
                        } else {
                            _ = GIDSignIn.sharedInstance.handle(url)
                        }
                    }
            } else {
                ContentUnavailableView(
                    "Uchiva unavailable", systemImage: "exclamationmark.triangle",
                    description: Text("Configure a valid HTTPS server in the app’s build settings.")
                )
            }
        }
    }

    private func parseGameDeepLink(_ url: URL) -> GameReference? {
        guard url.scheme == "uchiva", url.host == "game" else { return nil }
        let parts = url.pathComponents.filter { $0 != "/" }
        guard parts.count == 2 else { return nil }
        let reference = GameReference(competitionId: parts[0], gameId: parts[1])
        return reference.hasValidIDs ? reference : nil
    }
}

private struct PhoneShell: View {
    let session: SessionStore
    let bridge: PhoneWatchBridge
    @Binding var deepLinkGame: GameReference?
    @Environment(\.scenePhase) private var scenePhase
    @State private var displayName = ""

    var body: some View {
        Group {
            if let player = session.player {
                Dashboard(session: session, player: player, bridge: bridge, deepLinkGame: $deepLinkGame).id(session.scope)
            } else {
                signIn
            }
        }
        .onChange(of: session.scope) { _, _ in
            bridge.accountChanged()
            if session.player == nil {
                LiveActivityManager.shared.endAll()
            }
        }
        .onChange(of: session.hasRestored) { _, _ in bridge.publish(nil, revision: nil) }
        .task(id: [String(describing: scenePhase), session.scope?.uuidString ?? ""]) {
            guard scenePhase == .active, session.player != nil else { return }
            while !Task.isCancelled {
                await bridge.reportWatchReadiness()
                try? await Task.sleep(for: .seconds(600))
            }
        }
        .task(id: scenePhase) {
            if scenePhase == .active { await session.restore() }
        }
    }

    private var signIn: some View {
        ScrollView {
            VStack(spacing: 20) {
                if session.busy {
                    ProgressView().progressViewStyle(.linear).accessibilityLabel("Loading")
                }

                VStack(spacing: 10) {
                    Image("UchivaMark")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 68, height: 68)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .accessibilityHidden(true)
                    Text("Uchiva")
                        .font(UchivaFont.heading(28, relativeTo: .largeTitle))
                        .accessibilityAddTraits(.isHeader)
                    Text("Keep score and follow your competitions.")
                        .font(.subheadline)
                        .foregroundStyle(UchivaColor.mutedText)
                        .multilineTextAlignment(.center)
                }
                .padding(.top, 36)

                if let message = session.message {
                    Text(message)
                        .font(.callout)
                        .foregroundStyle(UchivaColor.abandonedFg)
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(UchivaColor.abandonedBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                VStack(alignment: .leading, spacing: 14) {
                    if let registration = session.registration {
                        if let approval = registration.approval {
                            Text("Account approval").font(UchivaFont.heading(20, relativeTo: .title3))
                            Text(approval.message).foregroundStyle(UchivaColor.mutedText)
                            Button("Check approval") { Task { await session.register(nil) } }
                                .buttonStyle(.borderedProminent)
                                .frame(maxWidth: .infinity)
                        } else {
                            Text("Create your player profile").font(UchivaFont.heading(20, relativeTo: .title3))
                            Text(registration.email).foregroundStyle(UchivaColor.mutedText)
                            TextField("Display name", text: $displayName)
                                .textFieldStyle(.roundedBorder)
                                .textContentType(.nickname)
                                .onChange(of: registration.registrationToken) { _, _ in displayName = "" }
                            Button("Create profile") { Task { await session.register(displayName) } }
                                .buttonStyle(.borderedProminent)
                                .disabled(displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                                .frame(maxWidth: .infinity)
                        }
                        Button("Cancel", role: .cancel) { Task { await session.signOut() } }
                            .frame(maxWidth: .infinity)
                    } else {
                        VStack(spacing: 12) {
                            Text("Sign in to Uchiva")
                                .font(UchivaFont.heading(20, relativeTo: .title3))
                            Button { Task { await session.signIn(.google) } } label: {
                                Text("Continue with Google")
                                    .font(.headline)
                                    .foregroundStyle(UchivaColor.text)
                                    .frame(maxWidth: .infinity)
                                    .frame(minHeight: 44)
                            }
                            .buttonStyle(.bordered)
                            .tint(UchivaColor.secondary)
                            AppleSignInButton { Task { await session.signIn(.apple) } }
                                .frame(height: 48)
                            Text("If you cannot sign in to your original account, contact Uchiva support (info@vhonta.dev).")
                                .font(.footnote)
                                .foregroundStyle(UchivaColor.mutedText)
                                .multilineTextAlignment(.center)
                        }
                    }
                }
                .padding(22)
                .frame(maxWidth: .infinity)
                .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .stroke(UchivaColor.border, lineWidth: 1)
                )

                HStack(spacing: 18) {
                    if let privacy = try? session.api.url("/privacy") {
                        Link("Privacy policy", destination: privacy).font(.footnote)
                    }
                    if let deletion = try? session.api.url("/delete-account") {
                        Link("Delete account", destination: deletion).font(.footnote)
                    }
                }
                .padding(.top, 4)
            }
            .frame(maxWidth: 420)
            .frame(maxWidth: .infinity)
            .padding(24)
        }
        .disabled(session.busy)
        .background(UchivaColor.panel.ignoresSafeArea())
        .foregroundStyle(UchivaColor.text)
    }
}
