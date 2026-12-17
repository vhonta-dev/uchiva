import SwiftUI
import UchivaCore

@main
struct UchivaWatchApp: App {
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 8) {
                Image("UchivaMark").resizable().scaledToFit().frame(width: 32, height: 32).accessibilityHidden(true)
                Text("Uchiva").font(.headline).accessibilityAddTraits(.isHeader)
                Text("Open Uchiva on your paired iPhone.")
                    .font(.footnote)
                    .multilineTextAlignment(.center)
            }
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .foregroundStyle(Color(uchiva: UchivaTokens.headerText))
            .background(Color(uchiva: UchivaTokens.header).ignoresSafeArea())
        }
    }
}
