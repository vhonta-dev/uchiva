import SwiftUI
import GoogleSignIn
import UchivaCore

@main
struct UchivaApp: App {
    @State private var session: SessionStore?
    @State private var bridge: PhoneWatchBridge?

    init() {
        let session = SessionStore.configured()
        _session = State(initialValue: session)
        _bridge = State(initialValue: session.map { PhoneWatchBridge(session: $0) })
    }

    var body: some Scene {
        WindowGroup {
            if let session, let bridge {
                PhoneShell(session: session, bridge: bridge)
                    .tint(Color(uchiva: UchivaTokens.action))
                    .onOpenURL { url in _ = GIDSignIn.sharedInstance.handle(url) }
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
    let bridge: PhoneWatchBridge
    @Environment(\.scenePhase) private var scenePhase
    @State private var displayName = ""

    var body: some View {
        Group {
            if let player = session.player {
                Dashboard(session: session, player: player, bridge: bridge).id(session.scope)
            } else {
                signIn
            }
        }
        .onChange(of: session.scope) { _, _ in bridge.accountChanged() }
        .onChange(of: session.hasRestored) { _, _ in bridge.publish(nil, revision: nil) }
        .preferredColorScheme(.light)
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
        VStack(spacing: 0) {
            header
            if session.busy { ProgressView().progressViewStyle(.linear).accessibilityLabel("Loading") }
            if let message = session.message {
                Text(message).font(.callout).padding().frame(maxWidth: .infinity, alignment: .leading)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let registration = session.registration {
                        if let approval = registration.approval {
                            Text("Account approval").font(.title2.weight(.semibold))
                            Text(approval.message)
                            Button("Check approval") { Task { await session.register(nil) } }
                                .buttonStyle(.borderedProminent)
                        } else {
                            Text("Create your player profile").font(.title2.weight(.semibold))
                            Text(registration.email).foregroundStyle(Color(uchiva: UchivaTokens.mutedText))
                            TextField("Display name", text: $displayName)
                                .textFieldStyle(.roundedBorder).textContentType(.nickname)
                            Button("Request approval") { Task { await session.register(displayName) } }
                                .buttonStyle(.borderedProminent)
                                .disabled(displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                        Button("Cancel", role: .cancel) { Task { await session.signOut() } }
                    } else {
                        VStack(alignment: .center, spacing: 14) {
                            Text("Sign in to Uchiva").font(.title2.weight(.semibold))
                            Text("Keep score and follow your competitions.")
                                .foregroundStyle(Color(uchiva: UchivaTokens.mutedText))
                                .multilineTextAlignment(.center)
                            Button { Task { await session.signIn(.google) } } label: {
                                Text("Continue with Google").foregroundStyle(Color(uchiva: UchivaTokens.actionText)).frame(maxWidth: .infinity)
                            }.buttonStyle(.borderedProminent).controlSize(.large)
                            AppleSignInButton { Task { await session.signIn(.apple) } }
                                .frame(height: 48)
                            Text("If you cannot sign in to your original account, contact Uchiva support (info@vhonta.dev).").font(.footnote)

                        }
                        .padding(24)
                        .frame(maxWidth: .infinity)
                        .background(Color(uchiva: UchivaTokens.card), in: RoundedRectangle(cornerRadius: 12))
                        .padding(.top, 40)
                    }
                    if let privacy = try? session.api.url("/privacy") {
                        Link("Privacy policy", destination: privacy).font(.footnote)
                    }
                    if let deletion = try? session.api.url("/account/deletion") {
                        Link("Delete account", destination: deletion).font(.footnote)
                    }
                }
                .frame(maxWidth: 420)
                .frame(maxWidth: .infinity)
                .padding(24)
            }
            .disabled(session.busy)
        }
        .background(Color(uchiva: UchivaTokens.panel))
        .foregroundStyle(Color(uchiva: UchivaTokens.text))
    }

    private var header: some View {
        HStack(spacing: 8) {
            Image("UchivaMark").resizable().scaledToFit().frame(width: 32, height: 32).accessibilityHidden(true)
            Text("Uchiva").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Spacer()

        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .foregroundStyle(Color(uchiva: UchivaTokens.text))
        .background(Color(uchiva: UchivaTokens.panel).ignoresSafeArea(edges: .top))
    }
}
