# Setrai Module Map

Who owns which behavior, which files a task should read, and which endpoints
each feature serves. `docs/instruction.md` says what the product does;
`docs/architecture.md` sets the system-wide rules. Update this file in the same
pull request that changes ownership, dependencies, files or endpoints. It
describes the code as it is now; history belongs in `docs/decisions/`.

---

## 1. How to use this file

1. Find the module that owns the behavior in sections 3 to 5.
2. Read its entry, then only its directory and the modules it depends on.
3. If a task seems to need a module not listed as a dependency, stop and check
   `docs/architecture.md` before widening the change.

A normal task reads:

```text
AGENTS.md + the issue + its docs/instruction.md section + its entry here
+ the owning directory + the services it depends on
```

Server code is JavaScript (`.js`); client code is TypeScript built by Vite.
`scripts/check-architecture.mjs` enforces the import rules below: a server
feature may import only the features its entry lists, repositories only from
their owning feature, and the client never imports server code.

---

## 2. Composition and infrastructure

| Path | Owns |
|---|---|
| `src/server/index.js` | Startup, creating every service and route, API key check before routing, request dispatch, `GET /api/capabilities`, shutdown |
| `src/server/config/` | `.env` parsing (`config.js`), capabilities `{ ai, aiImage }` (`capabilities.js`) |
| `src/server/db/connection.js` | Opening SQLite, pragmas, running migrations and seeds |
| `src/server/db/schema.js`, `migrations.js` | Canonical schema; the ordered migration list and runner |
| `src/server/db/local-schema.js` | The supported-column contract migrations use to drop obsolete columns without touching IDs or history |
| `src/server/db/repositories/` | All SQL: `exercises/`, `programs/`, `sessions.js`, `body.js`, `settings.js`, `api-keys.js` |
| `src/server/db/seed/` | Bundled library (see below) |
| `src/server/shared/http.js` | JSON responses, bounded body reading, same-origin write check |
| `src/server/shared/static-client.js` | Serving the built web app with cache headers |
| `src/shared/*.json` | Data shared by server and client: `exercise-taxonomy.json`, `exercise-secondary-muscles.json`, `training-goals.json` |

Settings in SQLite (profile preferences) are not deployment configuration:
secrets and provider settings stay in `.env`.

**Seeds.** `seed/seed.js` reconciles `exercise-seeds.json` (56 exercises) and
`program-seeds.json` (seven workouts) after migrations. Each seed has an
immutable `seed_key`, a monotonic `seed_revision` and a stored baseline: equal
or older revisions are no-ops; newer ones update only fields that still match
the baseline, so local edits survive. Deletion tombstones stop removed seeds
coming back. Workout members reference exercise seed keys, resolved to local
IDs. Seed code may use the exercise and program repositories for
initialization only. Artwork: `public/images/exercises/seed/`.

**Repositories** are imported only by their owning feature (`exercises`,
`programs`, `sessions`, `body`, `profile` for settings, `auth` for API keys).
Other features use that feature's service.

---

## 3. Server features

### exercises

- Directory: `src/server/exercises/` (`routes`, `service`, `write` validation,
  `taxonomy`, `media`). Repository: `exercises/`.
- Depends on: nothing.
- Spec: instruction.md 5-7, 15.
- Endpoints: `GET|POST /api/exercises`, `GET|PATCH|DELETE /api/exercises/:id`,
  `POST /api/exercises/upload`; serves `GET|HEAD /media/exercises/*`.
- Library, search, filters, favorites, validation from the shared taxonomy
  (movement type, muscles, equipment), local images only (external image URLs
  are suppressed). No remote discovery or publishing.
- `sweepOrphanedExerciseImages` (`media.js`) deletes uploads no exercise or
  live workout references, once older than 24 hours, at startup and daily.
  Uploaded media is served with a sandbox CSP and `nosniff`.

### programs

- Directory: `src/server/programs/` (`routes`, `service`, `validation`,
  `blocks`). Repository: `programs/`.
- Depends on: exercises.
- Spec: instruction.md 8.
- Endpoints: `GET|POST /api/programs`, `GET|PATCH|DELETE /api/programs/:id`,
  `POST /api/programs/:id/duplicate`.
- Programs, ordered exercises, prescriptions and `blocks` (supersets, EMOM,
  circuits), validated with a `400` and the reason.

### sessions

- Directory: `src/server/sessions/` (`routes`, `service`, `live-state`,
  `progression`, `progression-queries`). Repository: `sessions.js`.
- Depends on: exercises, programs, profile (weight unit).
- Spec: instruction.md 9-11.
- Endpoints: `GET|POST /api/sessions`, `GET|PATCH|DELETE /api/sessions/:id`
  (PATCH saves live state; DELETE discards an active session only),
  `POST /api/sessions/:id/finish`, `GET /api/sessions/:id/next-targets`,
  `DELETE /api/sessions/:id/history` (a completed session and its sets),
  `POST /api/sessions/:id/sets`, `PATCH|DELETE /api/sessions/:id/sets/:setId`.
- `GET /api/sessions` with no query: newest 50 without sets (Today and other
  apps rely on it). Query: `from`/`to` (`YYYY-MM-DD` on `started_at`), `limit`
  (1-100000 or `all`), `includeSets=1` (adds sets, `plannedExercises`, `blocks`).
  Bad values are `400`.
- Live state, clocks and timed sets are validated in `live-state.js`; effort
  ratings live in live state (`efforts`, per exercise slug).
- Progression targets (`progression.js`, pure) are captured into each planned
  exercise when a session starts; `progression-queries.js` serves next targets
  and the per-exercise target statistics shows. A start may seed a missing
  target weight from the latest weighted set; it never replaces a program
  weight.
- `listCompletedSessions` is the contract statistics and recovery read.

### body

- Directory: `src/server/body/`. Repository: `body.js`.
- Depends on: nothing.
- Spec: instruction.md 16.
- Endpoints: `GET|POST /api/body-weight`, `GET /api/body-weight/latest`,
  `GET|PATCH|DELETE /api/body-weight/:id`.
- Weights are stored in kilograms; dates are normalized.

### profile

- Directory: `src/server/profile/`. Repository: `settings.js`.
- Depends on: nothing.
- Spec: instruction.md 15, 17, 41.
- Endpoints: `GET|PATCH /api/profile`.
- Equipment owned, weight unit, training goal, time zone, other preferences.
  Equipment uses the taxonomy identifiers; goal presets come from
  `training-goals.json`.

### statistics

- Directory: `src/server/statistics/` (`volume`, `records`, `one-rep-max`,
  `streak`, `body-weight`, `exercise-progress`, `dates`).
- Depends on: sessions, exercises, body, profile.
- Spec: instruction.md 12.
- Endpoints: `GET /api/statistics`, `GET /api/statistics/exercises/:slug`
  (`404` for an unknown slug).
- Deterministic, over all history. Every figure a client shows (for example
  `bodyWeightChangeKg`, `trainingFrequency.thisWeekStart` in the profile time
  zone) is computed here so every consumer shows the same number.

### recovery

- Directory: `src/server/recovery/` (`calculator`, `muscle-map`, `readiness`).
- Depends on: sessions, exercises.
- Spec: instruction.md 13.
- Endpoint: `GET /api/recovery`, including `readiness` (the overall percent:
  the mean of the ten groups, untrained groups counted as fresh). Clients show
  it and never recompute it.
- 7-day lookback with stimulus decay; full load on the primary muscle, half on
  each secondary; a group is ready at 80%. Every controlled muscle resolves to
  one of the ten groups in `exercise-taxonomy.json` (chest variants to chest;
  back, lats, traps to back; deltoids to shoulders; forearms to biceps; abs,
  obliques to core; abductors to glutes; adductors to quadriceps). The same
  mapping drives the client body map.
- Exports `recoveryMuscleGroup`, `overallReadiness`, `workoutReadiness` for
  Quick Workout.

### quick-workout

- Directory: `src/server/quick-workout/` (`generator`, `scoring`,
  `constraints`).
- Depends on: recovery, exercises, profile, programs, sessions.
- Spec: instruction.md 14.
- Endpoints: `POST /api/quick-workout` (preview, not saved),
  `POST /api/quick-workout/start`.
- Deterministic and AI-free. Uses only groups at 80% or more, balances them
  round-robin, prefers exercises done before and compounds, offers same-group
  alternatives, never fills the plan with tired muscles. Prescriptions come
  from the profile goal preset, not exercise defaults. The hidden program a
  quick workout creates is removed when it is finished or discarded.

### backup

- Directory: `src/server/backup/` (`archive-stream`).
- Depends on: db connection only.
- Spec: instruction.md 40.
- Endpoints: `GET /api/backup/database` (a `.setrai` archive: database and
  `data/media`), `POST /api/backup/database` (restore: makes a safety archive,
  upgrades older schemas, swaps media, replaces rows in one transaction; plain
  SQLite files are still accepted). Never includes `.env`.

### auth

- Directory: `src/server/auth/`. Repository: `api-keys.js`.
- Depends on: nothing.
- Endpoints: `GET|POST /api/api-keys`, `DELETE /api/api-keys/:id`,
  `GET /api/api-keys/current`.
- Key generation and hashing, and the Bearer check `index.js` runs before
  routing. See `docs/architecture.md` section 12.

---

## 4. AI

AI is optional: every other feature works with it off, and nothing outside
this section requires it.

### ai (provider)

- Directory: `src/server/ai/`.
- Depends on: nothing.
- Spec: instruction.md 19-21.
- `client.js`: the only code that calls the provider. Chat completions with a
  JSON answer (`reasoning_effort` when set), `/images/generations`, and
  `/images/edits` for a picture that follows a reference; timeout 300 s by
  default (`AI_TIMEOUT_SECONDS`); errors with the key removed.
- `service.js`: `createAiService(config.ai)` -> `{ textReady, imageReady,
  answerJson({ system, messages }), picture({ prompt, reference, aspectRatio })
  }`; `503` when not configured.
- Holds no prompts, reads no database, imports no feature, never logs the key.

### coach

- Directories: `src/server/coach/`, `src/client/coach/`.
- Depends on: nothing by import. `index.js` passes in the AI service, the
  exercise image store and the profile, recovery, sessions, statistics,
  exercises, programs and Quick Workout services.
- Spec: instruction.md 6.1, 18.1.
- Endpoints: `POST /api/coach/ask` (`{ messages, focus }`, focus `{ kind:
  'exercise' | 'session' | 'program', id }`, -> `{ reply, plan?,
  actions? }`), `/review`, `/draft` (`{ request, scope, durationMinutes,
  programId? }` -> `{ draft }`; `scope: 'replace'` revises a saved program),
  `/save` (`{ draft, pictures }` -> `201 { scope, program, session? }`),
  `/picture` (exercise fields -> `201 { imageUrl, position }`).
- Server files: `context.js` builds the training context (weights in the
  user's unit; recovery only for a workout today, never for programs to keep);
  `prompts.js`; `drafts.js` checks a draft against the library, equipment and
  taxonomy; `formats.js` checks EMOM and superset fields and builds blocks as
  `builder-plan.ts` does; `service.js` has `ask`, `review`, `draft`, `save`
  (Save creates new exercises, then the program or today's workout, and
  removes the exercises if a later step fails); `pictures.js` with the style
  guide and `references/`.
- Client files: `button.ts` and `fab-scroll.ts` (the floating button),
  `page-focus.ts` (what the coach was opened from: the exercise or finished
  workout named by the address once the page shows it (`chooseFocus`, pure),
  else the program card expanded last, which program
  cards mark with `data-coach-program`, `data-coach-name` and
  `data-opened-at`),
  `persona.ts` (the avatar, greeting and starter questions; text pure),
  `sheet.ts`, `chat-view.ts`, `plan-view.ts` (planning and draft review),
  `waiting.ts` (keep-awake and the waiting timer), `picture-maker.ts` (used by
  the exercise editor when `aiImage` is on), `api.ts`, `styles.css`.
- Must not write exercises or programs except through their services, or send
  more training data than a task needs.

---

## 5. Client features

Each feature reaches the server only through its own `api.ts` (built on
`shared/api/client.ts`) and never imports server code. Canonical figures come
from the API; client code only formats them.

| Directory | Owns | Uses from other features |
|---|---|---|
| `src/client/app/` | Startup (`main.ts`, `application.ts`), routing (`router.ts`), navigation and history (`navigation.ts`, `menu-navigation.ts`, `section-navigation.ts`), the shell bars and Resume bar (`shell-navigation.ts`), route transitions, capability loading, the Today page (`today-page.ts`). Styles: `styles/tokens.css` is the only place design tokens live; `base.css`, `layout.css`, `today.css`; `editorial.css` and `design-system.css` should only shrink. | public page and API entries of every feature |
| `src/client/exercises/` | Library page and cards, filters (`filter-sheet.ts` adapter), detail (`detail-page.ts`, `detail-view.ts`, `progress-view.ts`), editor (`editor-page.ts`, `editor-taxonomy.ts`, image upload), body and muscle maps (`body-map.ts`, `muscle-map.ts`), image and format helpers other features use | profile, statistics API, coach picture maker |
| `src/client/workouts/` | Program library, cards, builder (`program-builder.ts`, pure `builder-plan.ts`); live session (`session-page.ts`, `live-*.ts`: plan, views, rest, audio, wake lock, ordered writes, progression); history (`history-*.ts`, monthly recap); session summary and share images | exercises, profile, recovery |
| `src/client/statistics/` | Progress Training and Body tabs, charts, records, share images (volume, record, body) | profile, exercises format |
| `src/client/recovery/` | Recovery page, labels and ordering | exercises body and muscle maps |
| `src/client/profile/` | Settings: training, equipment, units, time zone, appearance, backup, API keys (`api-keys.ts`); body-weight API in `body-weight/`; weight-unit conversion (`weight-units.ts`) | shared theme |
| `src/client/quick-workout/` | The Today recovery panel (`recovery-panel.ts`), swap and remove state (`recovery-plan.ts`), starting a quick workout through the server | exercises, workouts format and types |
| `src/client/coach/` | See section 4 | app capabilities, exercises images, workouts wake lock |
| `src/client/shared/` | API client (`api/`), date formatting, page chrome and states, filter sheet presentation, stat strip, share canvas kit (`share-canvas.ts`), image sharing, theme (`theme.ts`, also applied by the inline script in `index.html`), training time zone | app navigation only |

Shared code holds only what has a clear, stable job. Do not add
`utils.ts`, `helpers.ts` or `misc.ts`, and do not move feature code there
because two files use it.

---

## 6. Other paths

- `public/`: static assets, all of it readable by the browser: no secrets.
- `scripts/`: `check-architecture.mjs`, `docker-healthcheck.mjs` (uses
  `GET /api/capabilities`), `test-docker.mjs` (`npm run test:docker`, an
  isolated Compose smoke test). No application logic.
- `tests/`: server tests in `tests/`, client tests in `tests/client/`; a test
  loads the smallest set of modules it can.
- Deployment: `Dockerfile`, `.dockerignore`, `deploy/compose.yaml` (the image
  installer), `deploy/compose.build.yaml` (build from source),
  `deploy/.env.example`. No root `compose.yaml`. The image runs as non-root
  with data in the `/data` volume; secrets only at runtime.
  `.github/workflows/docker.yml` checks, then publishes `dockersette/setrai`
  (amd64, arm64) on `main`, tags and manual runs. Instructions:
  `docs/deployment.md`.
