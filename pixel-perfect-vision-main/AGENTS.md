<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Frontend is TanStack Start (not Vite + React Router); the AWS backend lives in `backend/` (FastAPI) and `infrastructure/` (SAM). Why: Lovable's web stack is fixed, the brief targets AWS.
- All data access goes through the `HavenApi` interface in `src/services/api`; the demo implementation is in `src/services/mock`, the HTTP one is selected only when `VITE_API_BASE_URL` is set. Why: production must never silently fall back to mock data.
- Business rules live in `src/domain` (pure TS, no React) and are mirrored in `backend/app/domain`. Why: algorithms must be testable without UI, HTTP or AWS.
- Signed-in screens live under `src/routes/_authenticated` with `ssr: false`. Why: the demo store and session are browser-only.
