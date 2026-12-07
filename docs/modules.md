# Setrai Module Map

This document defines code ownership and dependency boundaries for Setrai.

Its purpose is to help maintainers and AI coding agents identify:

- which module owns a behavior;
- which files should normally be read for a task;
- which dependencies are allowed;
- which areas should not be loaded unless the task genuinely crosses module boundaries.

`docs/instruction.md` defines product behavior.

`docs/architecture.md` defines system-wide architectural rules.

This file defines repository ownership.

---

# 1. How to use this document

Before modifying code:

1. Identify the feature that owns the requested behavior.
2. Read that feature's entry below.
3. Read only the owning directory and documented dependencies.
4. Do not scan unrelated features unless the task explicitly requires it.
5. Update this file if ownership or dependency boundaries change.

A normal task should usually require:

```text
AGENTS.md
+
relevant section of docs/instruction.md
+
relevant section of docs/modules.md
+
owning feature directory
+
documented dependencies
```

If routine changes require reading large unrelated areas of the repository, module boundaries should be reconsidered.

---

# 2. High-level ownership

`src/server/index.js` owns server startup, route registration, and shutdown.
It is the composition entry point rather than a feature directory; feature
business logic must remain in the owning modules below.

Server modules:


Client modules:

```text
src/client/app/
src/client/exercises/
src/client/workouts/
src/client/statistics/
src/client/recovery/
src/client/profile/
src/client/quick-workout/
src/client/shared/
```

---

# 3. Server configuration

## Location

```text
src/server/config/
```

## Owns

- environment loading;
- environment validation;
- typed application configuration;
- feature capability evaluation;
- startup configuration errors.

## Typical files

```text
env.ts
config.ts
capabilities.ts
```

## May depend on

- standard runtime libraries;
- configuration validation helpers.

## Must not depend on

- exercises;
- programs;
- sessions;
- AI implementation;
- client code.

## Notes

Feature modules should receive validated configuration rather than reading raw
environment variables throughout the codebase.

Avoid:

inside unrelated features.

Prefer:

---

# 4. Database core

## Location

```text
src/server/db/
```

## Owns

- SQLite connection;
- schema;
- migrations;
- transaction helpers;
- database lifecycle;
- repository construction.

## Typical files

```text
connection.ts
schema.ts
migrations.ts
```

## May depend on

- server configuration;
- SQLite library.

## Must not depend on

- client code;
- AI;
- HTTP route handlers.

## Notes

The database core manages persistence infrastructure.

Business behavior does not belong here.

## Seed initialization

Seed initialization lives under:

```text
src/server/db/seed/
```

It owns the bundled local startup library (56 Exercises and seven Workouts),
seed-data validation, and transactional per-record reconciliation after migrations.
Every bundled entity has an immutable Setrai `seed_key`, a monotonic
`seed_revision`, and a stored baseline. Equal or older revisions are no-ops;
newer revisions update only fields that still match the prior baseline, preserving
local edits. Partial databases receive missing seeds without losing user records,
and deletion tombstones prevent intentionally removed seeds from returning.
Workout seed members reference Exercise seed keys and resolve to installation-local
numeric IDs during reconciliation. Seed code may use the Exercise and Program
repositories as a database-initialization concern, but it must not own normal CRUD
behavior.

The data manifests are `src/server/db/seed/exercise-seeds.json` and
`src/server/db/seed/program-seeds.json`. Bundled exercise artwork lives under
`public/images/exercises/seed/`. Application logic in
`src/server/db/seed/seed.js` remains subject to normal size rules.

`src/server/db/local-schema.js` owns the migration-only supported-column contract.
Migrations retain local training columns derived from the canonical schema and
remove obsolete extra metadata without changing entity IDs or logged history.

---

# 5. Exercise repository

## Location

```text
src/server/db/repositories/exercises.ts
```

## Owns

Persistence for:

- exercises;
- favorites;
- exercise metadata;
- exercise image references;
- equipment metadata;
- muscle metadata;
- optional publication metadata.

## May depend on

- database connection;
- database types.

## Must not depend on

- HTTP routes;
- client code;
- AI prompts;

## Public consumers

Normally:

```text
src/server/exercises/
```

Other features should prefer the exercise service rather than importing the
repository directly.

---

# 6. Program repository

## Location

```text
src/server/db/repositories/programs.ts
```

## Owns

Persistence for:

- programs;
- program metadata;
- ordered program exercises;
- sets;
- reps;
- rest targets;
- weight targets;
- notes;
- blocks;
- optional publication metadata.

## Public consumer

Normally:

```text
src/server/programs/
```

Other features should use the program service contract.

---

# 7. Session repository

## Location

```text
src/server/db/repositories/sessions.ts
```

## Owns

Persistence for:

- workout sessions;
- session state;
- session completion;
- logged sets;
- reps;
- weight;
- timing information;
- session history.

## Public consumer

Normally:

```text
src/server/sessions/
```

Statistics, recovery, and AI should consume session data through documented
service contracts where practical.

---

# 8. Body repository

## Location

```text
src/server/db/repositories/body.ts
```

## Owns

Persistence for:

- body-weight entries;
- body-related historical measurements added later.

## Public consumers

Potentially:

```text
src/server/statistics/
src/server/ai/
src/server/profile/
```

through an owning service or documented contract.

---

# 9. Settings repository

## Location

```text
src/server/db/repositories/settings.ts
```

## Owns

Application-level persisted settings that belong in SQLite.

It does not own deployment-level secrets.

Examples of deployment configuration that do not belong here:


Those remain in environment configuration.

---

# 10. Exercises server feature

## Location

```text
src/server/exercises/
```

## Owns

- exercise library behavior;
- exercise search;
- filtering;
- favorites;
- exercise detail;
- exercise validation;
- canonical compound/isolation movement type persistence and migration from safe
  legacy tags (database migration 5);
- audited secondary-muscle repair for legacy exercise records that repeated only the
  primary muscle (shared correction data plus database migration 6);
- exercise availability;
- local-only exercise CRUD service contracts;
- local image path validation and suppression of legacy external image references;
- no remote discovery, import, or publication contracts.

## Typical files

```text
routes.ts
service.ts
types.ts
filter.ts
validator.ts
```

## May depend on

```text
src/server/db/repositories/exercises.ts
src/server/config/
```

## May expose contracts to

- programs;
- recovery;
- AI;

## Must not depend on

- client implementation;
- AI implementation.

## Important rule

Exercises remain local. Bundled content is reconciled by database seeds;
image uploads are stored on the Setrai server. No exercise service contract
fetches or publishes external content.

Uploads that no exercise and no workout in progress references are deleted by
`sweepOrphanedExerciseImages` (`media.js`) at startup and daily, once older
than 24 hours. It only touches regular files directly in `media/exercises/`
whose names match the upload pattern.

---

# 11. Programs server feature

## Location

```text
src/server/programs/
```

## Owns

- program creation;
- program editing;
- program validation;
- exercise ordering;
- prescriptions;
- duplication;
- program detail;
- program service contracts;
- local program representation and stable seeded workout references;
- bounded program metadata and prescription validation in `validation.js`.

## Typical files

```text
routes.ts
service.ts
types.ts
validator.ts
builder.ts
```

## May depend on

```text
program repository
exercise service
```

## May expose contracts to

- sessions;
- AI;
- recovery where required.

## Must not depend on

- client implementation.

---

# 12. Sessions server feature

## Location

```text
src/server/sessions/
```

## Owns

- workout session creation;
- live session state;
- set logging;
- session completion;
- historical session retrieval;
- session summaries;
- workout timing.
- snapshot plans and bounded live-state/set-location validation in `live-state.js`;
- additive session-plan, clock and timed-set persistence through migration 2 and
  the Session repository; `PATCH /api/sessions/:id` saves live state and `DELETE`
  discards active sessions only; `DELETE /api/sessions/:id/history` deletes a
  completed session (and its sets) from history.
- `GET /api/sessions` with no query returns the newest 50 sessions without
  sets (the contract the plugin and Today use). Optional query: `from` / `to`
  (`YYYY-MM-DD`, inclusive, on `started_at`; a range returns every match),
  `limit` (1-100000 or `all`) and `includeSets=1`, which adds each session's
  sets, `plannedExercises` (embedded exercise cut to id, slug, name,
  muscle_group, muscles) and `blocks` from two queries. History uses
  `?includeSets=1&limit=all`. Bad values return `400`.
- next-session progression targets in `progression.js` (pure; the service
  passes recent history, the exercise and the profile weight unit) captured
  into each planned exercise as `progression` when a session starts;
  `progression-queries.js` applies the profile switch and serves
  `GET /api/sessions/:id/next-targets` and the per-exercise target Statistics
  adds to exercise progress. Effort ratings live in the session's live state
  (`efforts`, per exercise slug) and are read back with recent history.
- `listCompletedSessions` loads finished sessions and their sets in two
  queries; Statistics reads all of them, Recovery only those inside its
  lookback window.

## Typical files

```text
routes.ts
service.ts
types.ts
summary.ts
validator.ts
```

## May depend on

```text
session repository
program service
exercise service
profile service (weight unit for progression targets)
```

## May expose contracts to

- statistics;
- recovery;
- AI;

## Must not depend on

- AI implementation;

---

# 13. Body Weight server feature

## Location

```text
src/server/body/
```

## Owns

- body-weight entry validation;
- date normalization;
- kilogram-only canonical weight handling;
- body-weight service contracts;
- body-weight HTTP routes.

## Typical files

```text
routes.ts
service.ts
types.ts
validator.ts
```

## May depend on

```text
body repository
```

## May expose contracts to

- statistics;
- AI;
- profile where required.

## Must not depend on

- statistics;
- AI implementation;

---

# 14. Profile server feature

## Location

```text
src/server/profile/
```

## Owns

- local profile behavior;
- user-managed application preferences;
- display name and avatar URL;
- canonical equipment preference;
- weight-unit display preference;
- training goal preference;
- profile service contracts;
- profile HTTP routes.

## Typical files

```text
routes.ts
service.ts
types.ts
validator.ts
```

## May depend on

```text
settings repository
```

## May expose contracts to

- statistics;
- recovery;
- Quick Workout;
- AI.

## Must not depend on

- deployment configuration secrets;
- AI implementation;
- statistics internals.

## Important rule

Deployment configuration remains in `.env`. Local profile preferences live in
configuration.

---

# 15. Statistics server feature

## Location

```text
src/server/statistics/
```

## Owns

Derived training statistics such as:

- training frequency;
- weekly volume;
- exercise volume;
- muscle distribution;
- estimated 1RM;
- personal records;
- training streak;
- body-weight trends;
- per-exercise progress (`GET /api/statistics/exercises/:slug` in
  `exercise-progress.js`: finished sessions newest first with sets, top set,
  best estimated 1RM and volume, plus all-time bests; `404` for an unknown
  slug). The exercise detail page shows it in `src/client/exercises/progress-view.ts`.

## Typical files

```text
routes.ts
service.ts
volume.ts
records.ts
exercise-progress.ts
streak.ts
body-weight.ts
```

## May depend on

```text
session service
exercise service
body service
profile service where needed
```

## Must not depend on

- AI.

## Important rule

Statistics are deterministic. They consume completed session history through the
Session service, exercise muscle metadata through the Exercise service, and
body-weight history through the Body service. Statistics must not query feature
repositories directly while service contracts exist. Derived figures shown in
the client, such as `bodyWeightChangeKg`, are computed here and returned by the
API so every consumer shows the same number.

AI may interpret statistics, but statistics must not require AI.

---

# 15. Recovery server feature

## Location

```text
src/server/recovery/
```

## Owns

- muscle recovery calculations;
- training load interpretation;
- deterministic readiness state;
- exercise suitability based on recovery;
- data used by Quick Workout.

## Typical files

```text
service.ts
calculator.ts
muscle-map.ts
types.ts
```

## May depend on

```text
session service
exercise service
```

## May expose contracts to

- AI;
- Quick Workout;
- client APIs.

## Must not depend on

- AI;

## Important rule

Recovery is deterministic. It consumes completed session history through the
Session service and exercise muscle metadata through the Exercise service.
Recovery must not query feature repositories directly while service contracts
exist. The initial model uses a 7-day lookback and a simple stimulus-decay
calculation; AI may consume recovery state, but Recovery must never require AI
to function. Readiness becomes ready at 80%. The recovery response includes
`readiness`, the overall percent shown on Today and Recovery: the mean of the ten
Recovery groups with untrained groups counted as fresh. Clients display it and
must not recompute it. The public `recoveryMuscleGroup`, `overallReadiness`
and `workoutReadiness` exports in `service.js` (implemented by `readiness.js`)
canonicalize primary groups and aggregate readiness conservatively for Quick
Workout; absent groups are treated as fresh by the generator.

Every controlled primary and secondary muscle declares or resolves to one of the
ten Recovery groups in `src/shared/exercise-taxonomy.json`. Detailed values are
folded into their anatomical Recovery region: chest variants to chest; back,
lats and traps to back; deltoids to shoulders; forearms to biceps; abs and
obliques to core; hip abductors to glutes; and hip adductors to quadriceps. This
same mapping drives the server readiness contract and the client body map so a
controlled muscle cannot be silently omitted. The calculator applies full load
to the primary muscle and half load to each secondary muscle; if normalization
collapses both to the same muscle, the full primary load wins.

---

# 16. Quick Workout server feature

## Location

```text
src/server/quick-workout/
```

## Owns

- deterministic Quick Workout generation;
- exercise scoring and tie-breaking;
- duration constraints;
- goal-based prescriptions;
- ready-only eligibility and same-muscle alternative pools;
- Quick Workout HTTP routes.

## Typical files

```text
service.ts
generator.ts
scoring.ts
constraints.ts
routes.ts
```

## May depend on

```text
recovery service
exercise service
profile service
session service
```

## Must not depend on

- AI;
- Statistics;
- feature repositories directly.

## Important rule

Quick Workout is deterministic and works with AI disabled. It consumes Recovery
readiness rather than recalculating recovery, consumes Profile equipment and
goal preferences rather than duplicating settings, and generates preview plans
without persisting them automatically. Ready-only selection uses primary groups
at 80% or higher, round-robin group balancing, completed-before/compound scoring,
and same-group alternative pools. It never fills the plan with tired muscles.
Every generated prescription comes from the active Profile goal preset; exercise
default sets, reps, and rest do not override it. Those legacy exercise fields are
retained only for storage compatibility.
Goal labels, descriptions, and prescription values are owned by
`src/shared/training-goals.json` and consumed by both Quick Workout and the
Settings Training guide.
Session startup may seed a missing target weight from the exercise's latest completed
weighted set. It never replaces an explicit Program weight, and historical achieved
reps do not override the current goal-based target reps or rest.

---

# 17. AI provider

## Location

```text
src/server/ai/
```

## Owns

- the connection to an OpenAI-compatible provider in `client.js`: chat
  completions with a JSON answer, pictures from a prompt
  (`/images/generations`) and pictures that follow a reference picture
  (`/images/edits`, JSON with a data URL), timeouts, and error messages with
  the key removed;
- `service.js`: `createAiService(config.ai)` with `textReady`, `imageReady`,
  `answerJson({ system, messages })` and `picture({ prompt, reference,
  aspectRatio })`; `503` when not configured.

## Must not

- hold prompts or decide what data is sent; the features that use it do;
- read the database or import any other feature;
- log or return the API key.

The AI features themselves (the coach and exercise pictures) are built on this
service and documented with their own module.

---

# 17.1 Coach (AI features)

## Location

```text
src/server/coach/
src/client/coach/
```

## Owns

- exercise pictures in `pictures.js`: the pose prompt, the body-position
  guess, the style guide, the four reference pictures in `references/`, and
  `createPictureMaker({ aiService, referencesDir, storeImage })`;
- `POST /api/coach/picture` in `routes.js`: `{ name, description, muscleGroup,
  equipment, instructions }` in, `201 { imageUrl, position }` out; the picture
  is stored like an upload and attached to nothing;
- the client picture maker in `src/client/coach/picture-maker.ts`, shown only
  when `aiImage` is available and used by the exercise editor;
- the coach (instruction.md 18.1): `context.js` gathers the training context
  from the profile, recovery, sessions, statistics, exercise and program services
  (weights in the user's unit); `prompts.js`; `drafts.js` checks a draft
  against the library, owned equipment and the taxonomy (`checkDraft`,
  `checkPictures`); `formats.js` checks EMOM and superset fields on draft
  exercises with the builder's rules and builds program blocks from them as
  `builder-plan.ts` does; `service.js` has `ask`, `review`, `draft` and `save`, where
  Save creates new exercises then the program or today's started workout and
  removes the exercises again if a later step fails;
- routes `POST /api/coach/ask` (`{ messages, focus }` to `{ reply, plan?,
  actions? }`, where `plan` is `{ request, scope, durationMinutes }` for Draft
  it and `actions` are Delete and Apply fix buttons matched to saved programs
  by `chatActions`); `/draft` with `scope: 'replace'` and `programId` revises
  a saved program, and Save with that scope updates it,
  `/review`, `/draft` (`{ request, scope, durationMinutes }` to `{ draft }`)
  and `/save` (`{ draft, pictures }` to `201 { scope, program, session? }`);
- the client: the floating button with its scroll rule in `button.ts` and
  `fab-scroll.ts`, the sheet in `sheet.ts`, the conversation in
  `chat-view.ts`, planning and the draft review in `plan-view.ts`, and
  `styles.css`; mounted by the app shell when `ai` is available.

## May depend on

Nothing by import: `src/server/index.js` passes in the AI service, the
exercise image store and the profile, recovery, sessions, statistics,
exercise, program and Quick Workout services. Client: the app capabilities and
navigation icons, exercise image helpers, the shared sheet styles.

## Must not

- write exercises or programs except through their services;
- send more training data than a task needs.

---

# 19. Client application shell

## Location

```text
src/client/app/
```

## Owns

- application startup;
- routing;
- navigation and browser history in `menu-navigation.ts`;
- capability loading;
- top bar, sidebar, bottom navigation, and the now-training Resume bar in
  `shell-navigation.ts`, styled by `styles/layout.css`;
- Today / Progress / Library destinations in `navigation.ts`; workout actions are
  never navigation items;
- the Today page in `today-page.ts` and `styles/today.css`, which composes the
  public Recovery, Quick Workout, Statistics, and Sessions client APIs without
  owning their logic;
- legacy path redirects in `application.ts`;
- shared Progress (Training/History/Body) and Library (Exercises/Programs)
  section navigation in `section-navigation.ts`;
- the single design-token source in `styles/tokens.css` (colour, the bundled
  Archivo typeface, radius, spacing); feature styles consume these tokens and
  must not redefine them or hardcode theme colours;
- base element and button styles in `styles/base.css`; remaining shared surface
  rules in `styles/editorial.css` and `styles/design-system.css`, which should
  shrink over time rather than gain new overrides;
- global app state;
- feature registration.

## Typical files

```text
main.ts
application.ts
router.ts
navigation.ts
shell-navigation.ts
menu-navigation.ts
section-navigation.ts
today-page.ts
capabilities.ts
```

## May depend on

Client feature public APIs.

## Must not contain

- exercise-specific business logic;
- workout runner internals;

---

# 20. Exercises client feature

## Location

```text
src/client/exercises/
```

## Owns

- exercise library UI;
- local-only exercise list backed by the exercise API, without Web/Update status
  strips or catalog import controls;
- exercise cards;
- search UI;
- filter UI;
- exercise filter facets and sheet/chip adapters in `filter-sheet.ts`, using the
  shared client filter sheet presentation contract;
- favorites UI;
- exercise detail loading/API state in `detail-page.ts`;
- detail card layout and collapsed instructions in `detail-view.ts`;
- exercise detail front/back muscle map;
- feature-owned body geometry in `body-map.ts` and highlighting in `muscle-map.ts`;
- canonical create/edit controls in `editor-taxonomy.ts`, consuming the shared
  exercise taxonomy, exposing controlled movement type, and rendering a synchronized
  primary/secondary muscle preview; free-form tags remain hidden compatibility metadata;
- exercise selection surfaces;
- public local-image and formatting helpers consumed by Workouts; external image
  URLs produce a local fallback and are never assigned to image elements;
- public `muscleRegion` and `muscleMapMarkup` presentation contracts consumed by
  Workouts for aggregate front/back muscle maps and focus labels.

## Typical files

```text
view.ts
cards.ts
filters.ts
favorites.ts
detail.ts
api.ts
types.ts
```

## May depend on

```text
src/client/shared/
exercise API
```

## Must not depend on

- server internals;
- statistics internals.

---

# 21. Workouts client feature

## Location

```text
src/client/workouts/
```

## Owns

- program library;
- shared client filter sheet presentation contract for program facets and chips;
- program-library and Home History/Recovery rendering in `page.ts`;
- local-only Library orchestration in `program-library.ts`, compact chrome and
  filter sheets in `program-browser.ts`, and styles in `browser.css`;
- expandable local cards in `program-card.ts` and `program-preview.ts`;
- derived program taxonomy/search in `program-taxonomy.ts`;
- program editor;
- program builder dialog in `program-builder.ts`, pure prescription/block
  planning in `builder-plan.ts`, and styles in `builder.css`;
- exercise selection for programs;
- live workout runner;
- runner lifecycle, saved clocks and training mutations in `session-page.ts`;
- deadline-based five-second countdown sound scheduling and cancellation in
  `live-audio.ts`, independent of UI polling and using device output timing
  and Workstr-compatible tone envelopes;
- gesture-only WebKit audio priming, silent keep-alive, interruption recovery,
  and context disposal in `live-audio-context.ts`;
- live-session screen-awake lifecycle and native/iOS fallback in
  `live-wake-lock.ts`, activated by training interaction and released on cleanup;
- ordered live-state saves in `live-writes.ts`, where a failed save never blocks
  the next set log or discard;
- pure strength/superset planning and EMOM schedule/phase clocks in `live-plan.ts`;
- full-screen chrome and clock painting in `live-shell.ts`, strength and EMOM
  worksheets in `live-strength-view.ts`/`live-emom-view.ts`, image sizing and
  device-local compact/expanded preference in `live-media.ts`, shared training
  elements in `live-components.ts`, corrections in `live-edit.ts`, and styling in
  `live-session.css`;
- rest overlay presentation and keyboard controls in `live-rest-view.ts` and
  shared countdown/rest styling in `live-rest.css`;
- set logging UI;
- live rest overlay (not a separate rest-timer module);
- workout completion;
- Home History/Recovery presentation composition;

## Typical files

```text
program-library.ts
program-builder.ts
session-page.ts
live-rest-view.ts
live-session.css
api.ts
types.ts
```

## May depend on

```text
client shared
exercise client public components where appropriate
program/session APIs
public local profile API for saved equipment and weight units
public profile weight-unit conversion helpers
Quick Workout public recovery panel
```

## Must not depend on

- server implementation files;

---

# 22. Statistics client feature

## Location

```text
src/client/statistics/
```

## Owns

- statistics dashboard;
- charts;
- records UI;
- streak presentation;
- body-weight history presentation.
- Training and Body views within the shared Home section navigation.

## May depend on

```text
statistics API
client shared chart helpers
```

## Must not calculate canonical statistics independently if the server owns them.

Presentation-only transforms are allowed.

---

# 23. Recovery client feature

## Location

```text
src/client/recovery/
```

## Owns

- muscle recovery/readiness presentation;
- recovery status labels;
- recovery card ordering for display;
- recovery empty/loading/error states on the Recovery page.

## May depend on

```text
recovery API
client shared formatting
```

## Must not

- recalculate recovery thresholds;
- duplicate backend recovery math;

---

# 24. Profile client feature

## Location

```text
src/client/profile/
```

## Owns

- local profile presentation;
- avatar;
- display name;
- training preferences;
- equipment;
- units;
- profile-related settings;
- database backup and restore controls through the backup server API.

The current local-only Settings page presents Training, Equipment, and Backup. Profile
identity controls are hidden; the shell passes no identity capability.

## Must not

- parse private keys;

---

# 25. Quick Workout client feature

## Location

```text
src/client/quick-workout/
```

## Owns

- Quick Workout form and preview;
- public `createRecoveryWorkoutPanel` entry in `recovery-panel.ts`, composed by
  the Today page, with duration choices, automatic building, and ready-muscle
  preview;
- pure same-muscle swap/removal state in `recovery-plan.ts` and panel styling in
  `recovery-panel.css`;
- target-muscle selection presentation;
- deterministic Quick Workout API client;
- start-workout action that creates a canonical Session through the server;
- Quick Workout loading, empty, and error states.

## May depend on

```text
Quick Workout API
Exercise client public image/types helpers
Workouts client public Session/Program types
client shared API
```

## Must not

- duplicate backend generation/scoring logic;
- create client-only workout sessions;

---

# 25. Shared client code

## Location

```text
src/client/shared/
```

## Owns

Only genuinely shared UI/infrastructure such as:

- API client;
- modal primitives;
- filter sheet and removable chip presentation in `filter-sheet.ts` and
  `filter-sheet.css`, consumed by Exercises and Workouts; feature adapters own
  facet values, filtering, persistence, and result counts;
- the stat strip in `stat-strip.ts` and `stat-strip.css`: one bordered row of
  figures (numeral over label), consumed by Today, Progress Training and Body,
  and the workout summary; callers own the values and labels;
- the share image kit in `share-canvas.ts`: the 1080x1350 sheet, a palette
  read once from the light design tokens, Archivo loading, the brand header,
  cards, the stat strip, footers and the body diagram's target scheme;
  consumed by the five share images in Workouts and Statistics, which own
  their data and layout and carry no colours of their own;
- the appearance preference in `theme.ts`: System, Light or Dark, stored on the
  device and applied to the root element and the browser chrome colour; the
  inline script in `index.html` applies the same key before first paint, and
  the palettes live in `app/styles/tokens.css`; Settings owns the control;
- buttons;
- icons;
- formatting;
- toast/notification primitives;
- safe shared types.

## Typical structure

```text
src/client/shared/
├── api/
├── ui/
├── formatting/
└── types/
```

## Important rule

Do not move feature-specific code here merely because two files use it.

Shared modules should have clear, stable responsibilities.

Avoid:

```text
shared/utils.ts
shared/helpers.ts
shared/misc.ts
```

---

# 26. Public assets

## Location

```text
public/
```

## Owns

Static assets such as:

- PWA icons;
- manifest;
- static images;
- fonts if bundled;
- service-worker assets where applicable.

## Must not contain

- secrets;
- server configuration;
- private keys;
- wallet seeds.

Everything in `public/` should be assumed accessible to the browser.

---

# 27. Architecture scripts

## Location

```text
scripts/
```

## Owns

Development tooling such as:

- architecture checks;
- generated module maps if introduced;
- validation scripts;
- repository maintenance tools.

Primary architecture checker:

```text
scripts/check-architecture.mjs
```

## Must not become

a place for production application logic.

---

# 28. Tests

## Location

```text
tests/
```

Tests should mirror feature ownership.

Recommended structure:


Feature tests should load only the smallest practical dependency set.

---

# 29. Capability ownership

Capability evaluation belongs on the server.

Capabilities:

```text
ai        a provider and text model are configured
aiImage   an image model is configured as well
```

Server configuration determines whether a capability is enabled.

The client consumes only the safe result.

Recommended flow:

```text
.env
 ↓
server config
 ↓
capabilities service
 ↓
GET /api/capabilities
 ↓
client app shell
```

---

# 30. Quick Workout ownership

Quick Workout is a training feature, not an AI-only feature.

Its deterministic logic should live near:

```text
recovery
program/workout generation
```

depending on final implementation.

AI may enhance Quick Workout but must not own its base availability.

When implemented, this file must be updated with one explicit owning module.

Do not implement duplicate Quick Workout logic in both AI and workouts.

---

# 31. Equipment ownership

Equipment is user training configuration. Canonical exercise equipment identifiers,
along with exercise categories, difficulty and movement-type values, and recovery-safe muscle choices,
live in `src/shared/exercise-taxonomy.json`. The Exercises server validates manual
writes from it and the Exercises client builds editor controls from it.

Profile/preferences should consume the same identifiers rather than duplicating
equipment values across:

- exercises;
- AI;
- recovery;
- Quick Workout.

Consumers should receive equipment through a documented contract.

Display labels may evolve independently, but persisted identifiers remain stable.

---

# 32. Body-weight ownership

Body-weight persistence belongs in the database layer.

Business access should be exposed through a small body/profile service if the
feature grows beyond simple CRUD.

Statistics and AI should consume that contract rather than duplicate queries.

---

# 33. Backup and restore ownership

Backup/restore lives in a dedicated server module:

```text
src/server/backup/
```

It owns:

- SQLite backup;
- restore validation;
- restore lifecycle;
- full archive packaging and restoration for files under `data/media`.

It must not casually include `.env` secrets.

The module exposes `GET /api/backup/database` for a complete `.setrai` archive
and `POST /api/backup/database` for validated restore. Restore creates a complete safety
archive, upgrades older supported schemas, swaps media safely, and replaces canonical
database rows transactionally. Legacy standalone SQLite imports remain supported.
The Settings UI that invokes these routes remains owned by `src/client/profile/`.

---

# 34. Authentication ownership

Authentication lives in a dedicated module:

```text
src/server/auth/
```

It owns API keys for other apps: the `api_keys` table through
`src/server/db/repositories/api-keys.js`, key generation and hashing, the
Bearer check that `src/server/index.js` runs before routing, and the
`/api/api-keys` routes. It imports no other feature. The Settings section that
manages keys is `src/client/profile/api-keys.ts`. See `docs/architecture.md`
section 12.1.

Authentication should remain separate from:

- local training profile;

---

# 35. API ownership

Each feature should normally own its own routes.

Example:

```text
src/server/exercises/routes.ts
src/server/programs/routes.ts
src/server/sessions/routes.ts
```

Avoid a single giant API routing file containing business logic for all features.

A small central router may register feature routes.

---

# 36. Service contract rule

A feature's public service contract should be intentionally small.

Example:

```ts
programService.getProgram(id)
programService.createProgram(input)
programService.getProgram(id)
```

Do not expose every internal helper simply because another module wants access.

If another feature needs new information, add a purposeful contract rather than
importing internals.

---

# 37. Internal file rule

Files not documented as public contracts should be considered internal to their
feature.

For example:

```text
src/server/programs/validator.ts
```

should not normally be imported by AI.

They should import:

```text
src/server/programs/service.ts
```

or an explicitly exported contract.

---

# 38. Dependency direction summary

Preferred dependency direction:

```text
client
  ↓
HTTP API
  ↓
routes
  ↓
feature services
  ↓
repositories / integration adapters
  ↓
SQLite / external systems
```

Optional integrations:

```text
AI
 ↓
core service contracts
```


Avoid circular feature dependencies.

---

# 39. What agents should read by task

## Exercise card/UI change

Read:

```text
AGENTS.md
docs/instruction.md → exercise sections
docs/modules.md → Exercises client feature
src/client/exercises/
```

Possibly:

```text
src/client/shared/ui/
```

Do not read:


unless explicitly required.

---

## Program editor change

Read:

```text
docs/instruction.md → Programs
docs/modules.md → Programs server + Workouts client
src/server/programs/
src/client/workouts/
```

And only documented dependencies.

---

## Live session change

Read:

```text
docs/instruction.md → Workout sessions / Rest timer
docs/modules.md → Sessions server + Workouts client
src/server/sessions/
src/client/workouts/
```

---

## Statistics change

Read:

```text
docs/instruction.md → Statistics
docs/modules.md → Statistics server/client
src/server/statistics/
src/client/statistics/
```

---

## Recovery change

Read:

```text
docs/instruction.md → Recovery
docs/modules.md → Recovery
src/server/recovery/
```

Plus documented session/exercise service contracts.

---

## AI Coach change

Read:

```text
docs/instruction.md → AI
docs/modules.md → AI
src/server/ai/
```

Then only the service contracts required by the task.

---

# 40. Updating this map

Update `docs/modules.md` whenever:

- a new feature module is introduced;
- ownership moves between modules;
- a public service contract changes significantly;
- a feature gains a new allowed dependency;
- a cross-feature dependency is removed;
- a previously planned module becomes concrete.

Do not let this document become historical documentation.

It should describe the repository as it is intended to exist now.

Historical rationale belongs in:

```text
docs/decisions/
```

---

# 41. Primary module-design goal

A coding agent should be able to answer:

> Where does this behavior live?

without scanning the repository.

For most tasks, the answer should resolve to:

```text
one owning module
+
a small number of explicit contracts
```

If the answer becomes:

```text
several unrelated directories
+
multiple giant shared files
+
direct database access
+
integration internals
```

the module architecture has degraded and should be corrected.

# 42. Deployment packaging

Deployment owns `Dockerfile`, `.dockerignore`, `deploy/compose.yaml` (public
image installer), the optional source-build override `deploy/compose.build.yaml`,
and `deploy/.env.example`. There is no root `compose.yaml`; install folders are
empty directories that paste or download those templates.
The image includes shared taxonomy and training-goal definitions in both stages.
The multi-stage image builds the client and runs the existing server as a non-root
user; persistent application data lives in the `/data` named volume. Secrets are
supplied at runtime and never enter the Docker build context.

`scripts/docker-healthcheck.mjs` consumes the public capability HTTP endpoint.
`scripts/test-docker.mjs` (`npm run test:docker`) owns isolated Compose smoke tests
with a temporary environment and volume, without importing feature internals or
using operator data. `.github/workflows/docker.yml` checks the application
and container before publishing `dockersette/setrai` for amd64/arm64 on main,
version tags, or explicit manual runs. Docker Hub credentials exist only as Actions secrets.

Source installation remains independent. Installation, network exposure,
updates, backups, and publication instructions live in `docs/deployment.md`.
