# Krikbuzz Live

An independent, always-live simulated cricket match centre. The `demo` T20 match is generated locally; no cricket data API is required. PostgreSQL is authoritative for match state, delivery sequence, predictions and chat. Gemini credentials remain backend-only; numerical Ask answers use deterministic server calculations and factual fallback commentary keeps delivery publication independent of AI.

## Stack and architecture

React/Vite, Tailwind, React Router, Axios, native WebSocket; Express, `ws`, JWT, bcryptjs, Zod; PostgreSQL and Prisma; optional Gemini SDK. The simulator writes a delivery and scoreboard in a Prisma transaction, commits, then broadcasts; AI work never gates the ball event.

```mermaid
flowchart LR
  Browser[React client] <-->|REST + native WS| API[Express / WS gateway]
  API --> DB[(PostgreSQL / Prisma)]
  Sim[Single simulator loop] --> DB
  Sim --> API
  API -. optional grounded generation .-> Gemini[Gemini API]
```

```mermaid
erDiagram
  User ||--o{ Prediction : submits
  User ||--o{ ChatMessage : writes
  Match ||--o{ Ball : stores
  Match ||--o{ Prediction : receives
  Match ||--o{ ChatMessage : contains
  Innings ||--o{ Ball : groups
  Team ||--o{ Player : fields
```

## Live data source

`demo` remains explicitly simulated and is not presented as a real fixture. Home renders a separate CricketData provider board above the demo. CricketData `currentMatches` returns provider fixtures and score snapshots; it does not provide this demo’s ball-by-ball WebSocket events. Actual update freshness depends on provider plan (free tier has documented hit limits and lag).

Selecting a provider match opens `/real-match/:id`. The backend requests CricketData `match_scorecard` and `match_squad`, caches results for one minute, and the page renders returned fields only. Some competitions/plans omit these endpoints; the UI displays unavailable states and never invents batter figures. Provider details remain snapshots, not delivery-by-delivery WebSocket events. Provider requests are subject to account quota/availability and can fail safely.

## Neon setup

Use only the Neon PostgreSQL project. Put the rotated pooled URL in backend `DATABASE_URL` and Neon’s direct/unpooled URL in `DIRECT_URL` (or retain Neon CLI’s `DATABASE_URL_UNPOOLED`, which the migration script aliases). Prisma uses pooled queries with the Prisma 6-compatible `@prisma/adapter-neon`, and direct connections for migration commands. `.env` and `.env.local` are ignored. Do not run Neon env-pull; it previously exposed a credential in tool output.

## Windows PowerShell setup

Requires Node.js 20+ and a rotated Neon credential in `.env`:

```powershell
npm install
npm run db:setup
npm run dev
```

Migration uses `DIRECT_URL`; seeding runs only after a successful migration (`db:setup`). Standalone `npm run db:seed -w server` requires schema already migrated. No command resets or drops the Neon database.

Frontend: `http://localhost:5173`; API: `http://localhost:5000`. Set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` in `.env` before starting to provision an admin. Set `JWT_SECRET` to a random production value. Gemini is optional; no key is exposed to browsers. `DATABASE_URL` must be Neon pooled; `DIRECT_URL` Neon direct (unpooled). Both need SSL (`sslmode=require`).

## API

`GET /api/health` reports process status; `GET /api/health/ready` also probes Neon. Other routes: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard`, `GET/POST /api/matches/:id/chat`, `POST /api/matches/:id/ask`, `POST /api/matches/:id/simulate` (admin only), `GET /api/admin` (admin only). Authenticated routes use `Authorization: Bearer <token>`.

WebSocket `ws://localhost:5000/ws?matchId=demo&since=0` sends ordered `{ "type":"ball", "seq":1, "ball":{}, "scoreboard":{} }` events. Reconnect supplies the last locally applied sequence. The gateway registers replay mode before the database query, buffers concurrent publications, emits stored rows ascending, then drains unique later sequence values before entering live mode.

Predictions use the upcoming over index (0-based API), ranges `0-5`, `6-10`, `11+`; exact earns 10 and adjacent earns 3. Submission locks against the match row and checks whether the over started. Chat permits five attempts per user per rolling ten seconds in one process. Messages use local checks and Gemini structured moderation when configured; unavailable Gemini fails closed with HTTP 503. Blocked text is not stored or broadcast.

Ask the match supports deterministic current score, current batters, run rate, chase requirement and current-over runs. Unsupported questions return the documented insufficient-data response. Gemini may rewrite a deterministic answer; ungrounded numeric output falls back to the deterministic sentence. Commentary broadcasts factual fallback immediately, then a queued Gemini job updates the stored ball and emits a separate `commentary` event. Missing keys mean fallback commentary only, not AI output. Innings completion can generate exactly three factual highlights.

## Security and operations

Passwords use bcrypt cost 12; signup fixes role to fan; tokens are JWT; admin authorization is server-side. Express has Helmet, origin-configured CORS, bounded JSON payloads, auth rate limiting, Zod input validation. WebSocket rejects unexpected production origins, enforces payload limits and closes slow clients. Use HTTPS/WSS and a persistent Node host in production. Simulator currently runs in one process only; do not run multiple API simulator-enabled replicas against this basic implementation.

## Match centre

`/match/demo` has Live, Scorecard, Stats, Predict, Leaderboard, Fan chat and Ask tabs. Predictions belong to the current simulator cycle; overs never bowled close with 0 points.

## Quotas and local databases

- Fan chat needs Gemini for moderation and rejects messages when it is unavailable or over quota. `CHAT_ALLOW_LOCAL_MODERATION=true` falls back to a basic word filter (much weaker).
- AI commentary covers only wickets and sixes, at most once a minute, while someone is watching.
- CricketData responses are saved in the database. The match list refreshes every 20 minutes while a match is live (`CRICKET_DATA_CACHE_MS`), hourly otherwise, and half as often after 70% of the daily requests are used. Finished scorecards are kept for a day; matches past the first 25 refresh every 6 hours. `npm run start` applies pending migrations.
- Non-Neon Postgres (for example `docker compose up -d`) works: set both `DATABASE_URL` and `DIRECT_URL` to it.
- Run one simulator per database. Set `SIMULATOR_ENABLED=false` locally if a deployed server already uses the same database.

## Accounts

- **Sign-up codes and password reset** need the mail relay in `docs/mail-relay.gs` plus `MAIL_WEBHOOK_URL`, `MAIL_WEBHOOK_SECRET` and `PUBLIC_URL`. Without it, sign-up works without a code and password reset is unavailable.
- With the relay set up, password login is followed by an emailed code (Google sign-in is not). Each sign-up, login and reset uses one of Gmail's roughly 100 daily emails.
- **Google sign-in** needs `GOOGLE_CLIENT_ID` (Google Cloud Console > Credentials > OAuth client ID > Web application), with the site URL under Authorised JavaScript origins. The button is hidden without it.
- Codes last 10 minutes (5 tries); reset links last 30 minutes, work once and sign out older sessions.
- After pulling schema changes, run `npm run db:migrate` before `npm run dev`.

## Test and build commands

```powershell
npm test
npm run build
npm run load -w server
```

The load script samples 50 clients for 15 seconds, reporting delivery counts, estimated inter-client latency, missing events and duplicates. It requires a running seeded server. 

## Deployment and limits

Deploy on Render as a single Node Web Service serving the frontend, API and WebSocket from one origin. Set Neon `DATABASE_URL`/`DIRECT_URL`, strong `JWT_SECRET`, `PUBLIC_URL` to the service origin and other backend credentials. Express serves `client/dist` at `/`; no second frontend host is required. A single-process simulator and in-memory fanout/rate limit are development-scale; 100,000 concurrent fans have not been tested.

Render frontend build: Vite/Tailwind/build packages live in `client.dependencies` so a production workspace install keeps the client build available. Render build command should be `npm install && npm run build`; start API with `npm run start -w server`.

Render blueprint `render.yaml` creates one Node service. Build runs `npm install --include=dev && npm run build && npm run db:generate -w server`; start generates Prisma Client again before launching. Set `PUBLIC_URL` to the service public origin. Node is pinned to 22.x, matching Prisma 6 support.

For Render JWT environment variable, generate a secret locally in PowerShell with `$bytes = [Security.Cryptography.RandomNumberGenerator]::GetBytes(48); [Convert]::ToBase64String($bytes)` and paste the resulting single line into Render’s `JWT_SECRET` field. Keep it private; never add it to source control or Vite variables. Changing it invalidates all existing login tokens.

Security note: npm production dependency audit is clean. Full audit has four high findings in Prisma 6 CLI/transitive development tooling (`deepmerge-ts`, `effect`); no vulnerable production dependency reported. Prisma 7 is the offered major fix and remains deferred until Neon migrations can be tested. Playwright E2E currently covers home navigation and signup-page entry only. Gemini remains unverified without configured credentials.
#   C r i c b u z z 
 
 
