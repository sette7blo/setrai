# Setrai Architecture

The technical boundaries code must follow. `docs/instruction.md` says what the
product does, `docs/modules.md` where each behavior lives, `docs/security.md`
how secrets and untrusted input are handled, `docs/configuration.md` which
settings exist. Durable rationale goes in `docs/decisions/`.

---

## 1. Shape of the system

```text
Browser / PWA  ->  HTTP API  ->  Setrai server (Node.js)  ->  SQLite
                                        |
                                        +-> AI provider (optional)
```

- Self-hosted: no Setrai-operated cloud, account or identity provider.
- The server is authoritative. SQLite holds every exercise, program, session,
  set, body weight and setting; the browser keeps only view state and a few
  device preferences (theme, live image size).
- Core training (library, programs, sessions, rest timer, statistics,
  recovery, Quick Workout, body weight, backup) works with AI off.

---

## 2. Repository layout

```text
src/server/         Node.js server, JavaScript
  index.js          composition: config, database, services, routes, startup
  config/ db/ shared/   infrastructure
  <feature>/        one directory per feature (see docs/modules.md)
src/client/         TypeScript web app, built by Vite into dist/client
  app/ shared/ <feature>/
src/shared/         JSON data used by server and client (taxonomy, goals)
public/             static assets, all public
scripts/ tests/ deploy/ docs/
```

---

## 3. Server

- `src/server/index.js` loads the config, opens the database (migrations and
  seeds run there), creates every service and route, then listens. The API key
  check and the cross-site write check run on every `/api/` request before any
  feature route. On `SIGINT`/`SIGTERM` it closes the HTTP server, then the
  database.
- Each feature directory has `routes.js` (parse and validate the request, call
  the service, send the response) and `service.js` (the behavior and the
  feature's public contract), plus files named after what they do
  (`progression.js`, `muscle-map.js`). Business logic does not live in routes.
- Expected errors carry a status (`400`, `404`, `409`, `413`, `415`, `503`);
  anything else is a `500` with no details (`docs/security.md` section 9).
  An AI failure never touches training data.

---

## 4. Database

- SQLite through the built-in `node:sqlite`; no ORM, raw SQL.
- All SQL lives in `src/server/db/repositories/`. A repository is imported only
  by its owning feature (enforced); other features call that feature's service.
- Repositories hold queries and mapping, not product rules.
- Schema changes are new numbered migrations in `migrations.js`; existing ones
  never change. Migrations keep entity IDs, local edits and history.
- Bundled exercises and workouts come from versioned seeds
  (`docs/modules.md` section 2).

---

## 5. Feature boundaries

A server feature may import another feature's `service.js` only when the
dependency is allowed in `scripts/check-architecture.mjs`
(`ALLOWED_SERVER_FEATURE_IMPORTS`); the same lists are in each
`docs/modules.md` entry. The AI provider and the coach import no feature:
`index.js` passes them the services they use.

```text
programs      -> exercises
sessions      -> programs, exercises, profile
statistics    -> sessions, exercises, body, profile
recovery      -> sessions, exercises
quick-workout -> recovery, exercises, profile, programs, sessions
exercises, body, profile, backup, auth, ai, coach -> none
```

Adding a dependency means changing the checker and `docs/modules.md` in the
same pull request. Circular dependencies are not allowed.

---

## 6. Client

- One directory per feature under `src/client/`; `app/` is the shell (routing,
  navigation, Today) and `shared/` holds genuinely shared UI and the API client.
- Each feature talks to the server through its own `api.ts`. The client never
  imports server code and never sees a secret.
- Figures (statistics, readiness, progression targets) come from the API; the
  client formats them and never recomputes them.
- Design tokens live only in `app/styles/tokens.css`.

---

## 7. Capabilities

`GET /api/capabilities` returns `{ ai, aiImage }`, computed from the config at
startup (`docs/configuration.md` section 3). The client shows AI surfaces only
when they are true; the server enforces the same rule on every AI route.

---

## 8. AI

AI is optional and server-side, split in two:

```text
src/server/ai/      the provider: an OpenAI-compatible client and service,
                    no prompts, no data, no feature imports
src/server/coach/   the AI features (coach, exercise pictures): build the
                    prompts, read training data through the services passed
                    in, check the answer, and write only through the owning
                    services when the user saves
```

One protocol (OpenAI chat completions and images) covers hosted providers and
a local Ollama, so there is no per-provider adapter. With `AI_ENABLED=false`
nothing in this section runs.

---

## 9. Recovery

Recovery is deterministic and AI-free. It reads completed sessions and exercise
muscles through their services, works from elapsed hours (not calendar days),
and returns per-group state plus the overall `readiness`. Quick Workout and the
coach consume it; nothing recomputes it.

---

## 10. Statistics

Statistics are deterministic and read-only. They read sessions, exercises, body
weight and the profile through their services, over all history, and return
every figure a client shows.

---

## 11. Module size and naming

- Handwritten source files: prefer 100-300 lines; 400 is the limit (enforced;
  350 warns). A file already over it may shrink, never grow; a material change
  to one should split it. Data files (seeds, JSON) are exempt.
- No generic files: `utils`, `helpers`, `misc`, `common` are refused. Name a
  file after what it does.
- `shared/` takes code with at least two real consumers and a stable job, not
  code that merely happens to be used twice.

---

## 12. API keys

`src/server/auth/` owns API keys for other apps (such as the Omarchy plugin).
A key is `setrai_` plus 43 base64url characters, created in Settings, shown
once, and stored only as a SHA-256 hash with a short visible prefix. Every key
currently has the `admin` scope: full read and write access to the API.

`src/server/index.js` calls `authRoutes.authenticate(req)` for every `/api/`
request before routing:

- no `Authorization` header: the request proceeds unauthenticated, as before,
  because the web app has no login;
- `Authorization: Bearer <key>` with a valid key: the request proceeds and the
  key is passed to routes that require one;
- any other `Authorization` value, or an unknown or revoked key: `401`.

Keys identify other apps; they do not restrict access. A request with no
`Authorization` header can do everything a key can, including creating keys,
because the web app has no login. Access control is the network's job (trusted
LAN, VPN, or an authenticating proxy) until application authentication exists.

Routes: `GET /api/api-keys` (list, never the key itself), `POST /api/api-keys`
`{ name }` (returns `{ key, apiKey }` once), `DELETE /api/api-keys/:id`
(revoke, immediate), and `GET /api/api-keys/current` (describes the presented
key; `401` without one, so a client can test its key).

Two request rules guard the unauthenticated API against other websites in the
user's browser (`src/server/shared/http.js`):

- a write (`POST`, `PATCH`, `DELETE`, `PUT`) to `/api/` whose
  `Sec-Fetch-Site` header is present and is not `same-origin` or `none` gets
  `403`. Browsers set this header and pages cannot forge it; curl and other
  non-browser clients do not send it and are unaffected;
- a non-empty JSON body must be sent as `Content-Type: application/json`
  (or `application/*+json`), otherwise `415`. Requests with an empty body need
  no content type.

---

## 13. Day and week boundaries

Decision (issue #53): the profile's `timeZone` (an IANA name such as
`Europe/Berlin`) defines which calendar day and Monday-based week a workout
belongs to, by its finish time. The web app sets it from the browser on first
load when it is empty; until then the server uses UTC. Timestamps stay UTC in
the database; only the bucketing uses the zone.

- Server: `src/server/statistics/dates.js` (`dayKey`, `weekStartKey`) drives
  streaks, `trainingFrequency.thisWeek` and `weeklyVolume`. `GET /api/statistics`
  reports the zone it used as `timeZone`, and the Monday of the current week
  as `trainingFrequency.thisWeekStart` (the key of this week's `weeklyVolume`
  entry), so clients without time-zone support need no date math.
- Client: `src/client/shared/training-time-zone.ts` drives the History
  calendar, the monthly recap and Today's current week. Every profile read
  updates it.
- Week arithmetic runs on calendar dates, so DST changes cannot move a day.
- Recovery works from elapsed hours and does not use calendar days.

---

## 14. Tests and enforcement

- Server tests (`node --test`) live in `tests/`, client tests in
  `tests/client/`; a test loads the smallest set of modules it can, uses a
  temporary database, and never calls a paid AI API (fake providers only).
- `npm run check` runs `scripts/check-architecture.mjs`, the server and client
  tests and the build. The checker enforces: file size, generic file names,
  client never importing server code and server never importing client code,
  allowed cross-feature imports, repository ownership, no server secret names
  in client code, files inside a feature directory, and the required docs.
- `npm run test:docker` is an isolated Compose smoke test of an image.

---

## 15. Changing the architecture

Do not bend a boundary for one feature. When a change really needs a new
boundary or dependency: update this file and `docs/modules.md`, update the
checker if enforcement changes, add a decision record when the reason should
outlive the pull request, then implement it.
