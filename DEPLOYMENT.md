# Launch and deployment

## Architecture

- **Vercel:** React static site and Express/tRPC API (`api/[...path].ts`). The API never accepts video bytes.
- **MySQL-compatible database:** users, videos, clips, transcripts, exports, preferences, and the durable processing-job queue. TiDB Cloud Starter is one MySQL-compatible option; use a database reachable from both Vercel and the processing worker.
- **Cloudflare R2:** private storage for original and rendered videos. Browser uploads use short-lived, owner-scoped presigned URLs.
- **Cloudflare Worker + Workers AI:** authenticated transcription and clip-suggestion endpoints.
- **Separate container worker:** polls the MySQL job queue, uses FFmpeg/ffprobe to extract audio and render exports, and reads/writes R2. Do not run FFmpeg inside a Cloudflare Worker or a Vercel request.

Free quotas are limited and can change. Workers AI transcription is billed by audio minute and R2 has storage/operation quotas; monitor usage and configure billing limits. Long videos and repeated exports can incur charges.

## Required configuration

Copy `.env.example` to `.env` for local development. Never commit `.env` or paste secret values into source control.

Set these Vercel environment variables for **Production, Preview, and Development** as needed:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL-compatible connection URL. Use the provider's required TLS options. |
| `JWT_SECRET` | Random secret of at least 32 characters. |
| `VITE_APP_ID` | OAuth application ID; available to both the server and Vite build. |
| `VITE_OAUTH_PORTAL_URL` | OAuth sign-in portal origin; Vite build-time variable. |
| `OAUTH_SERVER_URL` | OAuth token/user-info API origin. |
| `R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com`. |
| `R2_BUCKET` | Private R2 bucket name. |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | R2 S3-compatible credentials with access only to the app bucket. |
| `CLOUDFLARE_AI_WORKER_URL` | Deployed AI Worker origin, without `/transcribe` or `/detect-clips`. |
| `CLOUDFLARE_AI_SERVICE_TOKEN` | Secret bearer token shared with the AI Worker. |

`OWNER_OPEN_ID` is optional and grants the configured OAuth identity the admin role. The app does not need `R2_PUBLIC_URL`; objects remain private and the API returns expiring download links.

## Setup sequence

1. **Provision the database.** Create the database and set `DATABASE_URL`. From a trusted developer environment, run:

   ```sh
   pnpm install --frozen-lockfile
   pnpm db:push
   ```

   `db:push` generates a reviewed Drizzle migration and applies all pending migrations. Keep generated SQL and snapshot files in source control. Do not run migrations as part of every Vercel request/deployment.

2. **Create a private Cloudflare R2 bucket.** Create an S3 API token scoped to that bucket. Configure bucket CORS to allow `PUT` from the exact Vercel production origin and any preview origins you intend to use; allow `Content-Type` and expose `ETag` if needed. Do not enable public bucket access. Remove abandoned objects under `users/*/uploads/` using an R2 lifecycle rule after a suitable retention period.

3. **Deploy the Cloudflare AI Worker.** The worker uses the `@cf/openai/whisper-large-v3-turbo` and `@cf/meta/llama-3.1-8b-instruct` Workers AI models.

   ```sh
   pnpm exec wrangler secret put SERVICE_TOKEN --config cloudflare/wrangler.toml
   pnpm worker:ai:deploy
   ```

   Set `CLOUDFLARE_AI_WORKER_URL` to the deployed worker origin and set `CLOUDFLARE_AI_SERVICE_TOKEN` to the same secret in Vercel and the processing-worker environment. Never put the token in `wrangler.toml`.

4. **Deploy the API and frontend to Vercel.** Import the repository, use the `pnpm` package manager, set the variables above, and deploy. Register this exact OAuth callback URL with the OAuth provider:

   ```text
   https://<your-production-domain>/api/oauth/callback
   ```

   The build runs `pnpm build`; direct media upload and rendering are handled outside Vercel.

5. **Deploy the processing container** to a persistent container/VM service with outbound access to the database, R2, and the AI Worker. Build from the repository root:

   ```sh
   docker build -f processing-worker/Dockerfile -t hindi-video-clipper-worker .
   ```

   Provide `DATABASE_URL`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_AI_WORKER_URL`, and `CLOUDFLARE_AI_SERVICE_TOKEN` as runtime secrets. Run one or more replicas; jobs are claimed atomically and stale jobs are retried. The worker needs writable temporary disk sized for the input video and rendered output.

6. **Verify the launch.**
   - `GET /api/health` returns `200`; `GET /api/ready` returns `200` only when MySQL is reachable.
   - Sign in and verify the OAuth callback returns to the deployed app.
   - Upload a short MP4/WebM/MOV; verify the video transitions from `uploading` to `processing` to `ready`, and transcript/clips appear.
   - Request an export and verify it reaches `completed` and the signed download works.
   - Test malformed/oversized media, AI service failure, worker restart/retry, and access to another user's video/clip/export.

## Product limitations at launch

- YouTube URL import is intentionally unavailable; use direct upload. Add a compliant official ingestion flow before exposing it again.
- Upload limit is 2 GiB and processing rejects videos longer than four hours. Clips are limited to 180 seconds.
- Every rendered export burns in the generated SRT captions when available. R2 CORS must be configured for direct browser uploads.
- A production deployment is not complete until the external database, R2 bucket, OAuth app, AI Worker, and persistent FFmpeg worker are provisioned and their secrets are set.
