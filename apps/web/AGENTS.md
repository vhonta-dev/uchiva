# Web development

Follow the existing Feature-Sliced Design layout in `src/`. Keep app providers and route wiring in `app/`. Put route-specific views, forms, and coordination in the page slice that uses them. Put reusable resource models and state in `entities/`, and use slice entry points when importing across layers. Put generic HTTP and UI primitives in `shared/`.

Give each endpoint client a dedicated file under its slice's `api/`. Keep TanStack Query options and keys in a separate file beside the client. Pass the query's abort signal into read requests. Keep recoverable form state and prompts with the page. A page coordinating two entities can import both through their entry points.

For competition detail, follow the [route](src/app/main.tsx) to [CompetitionView](src/pages/competitions/ui/view.tsx), then to the [query options](src/entities/competition/api/competition.queries.ts) and [endpoint client](src/entities/competition/api/competition.client.ts). Detail and scoreboard share the viewer-scoped query and the [write reconciliation](src/entities/competition/model/refresh.ts). The [live hook](src/pages/competitions/model/use-competition-live.ts) requests a saved snapshot when a revision hint arrives. Read [ARCHITECTURE.md](../../ARCHITECTURE.md) before changing that contract.

Run `npm run check -w @uchiva/web` from the repository root for types and `npm run build -w @uchiva/web` for the production bundle. Use `npm run dev` for browser verification and exercise the route at desktop and phone widths when changing its UI.
