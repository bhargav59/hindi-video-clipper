# Hindi Video Clipper: Architecture and Launch Review

## Current status

The original API/database, upload, processing, editing, and export gaps have been implemented. The application is **not yet production-verified**: it still needs real provider credentials, a provisioned MySQL-compatible database, deployed services, and an end-to-end media run. Follow [DEPLOYMENT.md](./DEPLOYMENT.md) for provisioning and deployment.

## Project flowchart

```mermaid
flowchart TD
    Browser["React application"]
    OAuth["OAuth provider"]
    API["Vercel Express + tRPC API"]
    Session["HTTP-only JWT cookie"]
    DB[("MySQL-compatible database")]
    R2[("Private Cloudflare R2")]
    AI["Cloudflare Worker + Workers AI"]
    Worker["Persistent Node + FFmpeg worker"]

    Browser -->|"sign in"| OAuth
    OAuth -->|"callback / token exchange"| API
    API -->|"upsert / authenticate"| DB
    API -->|"set session"| Session
    Session -->|"authenticated tRPC requests"| API

    Browser -->|"create video"| API
    API -->|"owner-scoped upload URL"| Browser
    Browser -->|"direct upload"| R2
    Browser -->|"complete upload"| API
    API -->|"verify, promote object, enqueue job"| R2
    API --> DB

    Worker -->|"claim / heartbeat / update"| DB
    Worker -->|"download source / upload output"| R2
    Worker -->|"audio transcription / clip suggestions"| AI
    Worker -->|"persist transcript, clips, export status"| DB

    DB -->|"videos, clips, transcripts, export state"| API
    API -->|"tRPC data"| Browser
    Browser -->|"save clip edits / request export"| API
    API -->|"enqueue export job"| DB
    Worker -->|"FFmpeg render"| R2
    Browser -->|"request signed download URL"| API
    API -->|"temporary download URL"| Browser
    Browser -->|"download rendered video"| R2
```

## Implemented launch work

- Added typed MySQL persistence for users, videos, clips, subtitles, exports, preferences, transcriptions, and processing jobs, with reviewed migration history and ownership-aware API operations.
- Added Vercel API hosting, startup environment checks, liveness/readiness routes, and separate local Express startup.
- Implemented authenticated, size/type-limited direct-to-R2 uploads, object verification, private storage, and durable processing-job creation.
- Added a secret-protected Cloudflare AI Worker for Whisper transcription and Llama clip suggestions.
- Added a persistent container worker that claims/retries jobs, extracts audio, stores transcripts/clips, renders exports with FFmpeg, and stores private outputs.
- Connected the upload, dashboard, editor, and export UI to persisted data and processing status. Clip edits and subtitle styles are saved; errors in dashboard queries are visible.
- Removed the misleading YouTube import option because no compliant ingestion integration was selected.
- Fixed local HTTP session cookies to use `SameSite=Lax`, kept HTTPS cookies `Secure; SameSite=None`, and made unexpected auth/database failures propagate instead of appearing as signed-out requests.

## Remaining launch gates

1. **Provision external services and secrets.** Set up OAuth, a MySQL-compatible database, private R2 bucket, Cloudflare AI Worker, and persistent FFmpeg container. Apply migrations to the target database. Required settings and exact deployment steps are in [DEPLOYMENT.md](./DEPLOYMENT.md).
2. **Verify real integrations.** Test OAuth, R2 CORS/direct upload, AI transcription, clip persistence, FFmpeg exports, signed downloads, retries, and cross-user authorization with real deployed services. Unit tests do not replace this check.
3. **Configure operations and cost controls.** Monitor AI audio-minute usage, R2 storage/operations, database health, worker disk capacity, and processing failures. Set provider billing alerts/limits and an R2 lifecycle rule for abandoned staged uploads.
4. **Deploy with the supported runtime.** The project targets Node 22.x. The local environment used for checks may be on a different Node version; repeat final checks with Node 22 and build/deploy the Docker image.

## Product and operational limitations

- YouTube URL import is intentionally unavailable; users must upload a local MP4, WebM, or MOV file.
- Uploads are limited to 2 GiB and processing rejects videos longer than four hours. Clips are limited to 180 seconds.
- The app requires a persistent worker for full media processing; Vercel request handlers do not run FFmpeg.
- R2 must remain private and have browser CORS configured for each permitted frontend origin. Download links are temporary.
- Workers AI and other provider usage can incur charges beyond free quotas. See [DEPLOYMENT.md](./DEPLOYMENT.md).
- The production client bundle is currently about 513 kB minified; Vite warns that it exceeds its 500 kB chunk threshold. This is a performance follow-up, not a deployment blocker by itself.

## Validation history

Initial review identified missing DB methods, incomplete media flows, and type errors. Those code gaps have been addressed. Validation in the current environment:

- `pnpm check` — passed.
- `pnpm test` — passed, 20 tests across 5 files.
- `pnpm build` — passed; Vite reports a 513 kB minified client chunk.
- `pnpm db:generate` — passed; no schema changes pending.
- `pnpm exec wrangler deploy --dry-run --config cloudflare/wrangler.toml` — passed.
- Docker image build — not completed because the local Docker daemon is unavailable.
- Checks ran on Node 26 although the project targets Node 22.x (`.nvmrc`); repeat on Node 22 before launch.
- Live database, OAuth, R2, Workers AI, and end-to-end video processing were not verified.
