import SwiftUI
import UchivaCore

@MainActor
@Observable
final class PlayerSearch {
    struct Request: Equatable {
        let viewer: UUID?
        let query: String
        let retry: Int
    }

    var input = ""
    var retry = 0
    private var completed: (Request, Result<[Player], Error>)?

    func request(viewer: UUID?) -> Request {
        Request(viewer: viewer, query: input.trimmingCharacters(in: .whitespacesAndNewlines), retry: retry)
    }

    func result(for request: Request) -> Result<[Player], Error>? {
        guard completed?.0 == request else { return nil }
        return completed?.1
    }

    func load(_ request: Request, from directory: Directory) async {
        guard !request.query.isEmpty, request.viewer != nil else { return }
        do {
            try await Task.sleep(for: .milliseconds(300))
            let players = try await directory.search(request.query)
            try Task.checkCancellation()
            completed = (request, .success(players))
        } catch is CancellationError { }
        catch {
            if !Task.isCancelled { completed = (request, .failure(error)) }
        }
    }
}

struct PlayerSearchField: View {
    @Bindable var search: PlayerSearch
    let directory: Directory
    @Environment(\.locale) private var locale

    var body: some View {
        let request = search.request(viewer: directory.session.scope)
        Group {
            TextField(localized("search.placeholder", locale: locale), text: $search.input)
                .textInputAutocapitalization(.never)
                .task(id: request) { await search.load(request, from: directory) }
            if !request.query.isEmpty {
                switch search.result(for: request) {
                case .none:
                    ProgressView(localized("search.searching", locale: locale))
                case .success(let players) where players.isEmpty:
                    Text(localized("search.no_matches", locale: locale)).foregroundStyle(UchivaColor.mutedText)
                case .failure(let error):
                    Text(localizedErrorText(error, locale: locale)).foregroundStyle(UchivaColor.mutedText)
                    Button(localized("search.retry", locale: locale)) { search.retry += 1 }
                default:
                    EmptyView()
                }
            }
        }
    }
}
