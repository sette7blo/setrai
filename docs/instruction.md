# Setrai — Product Instructions

> This document is the authoritative product specification for Setrai.
>
> If implementation, comments, README content, or older documentation conflict
> with this file, this file defines intended product behavior unless a newer
> architecture decision explicitly supersedes it.

---

# 1. Product objective

Setrai is a self-hosted, AI-native fitness and workout tracking application.

It is designed primarily for users who are comfortable running their own software
and want:

- full control of their training data;
- a local server and database;
- AI-assisted training features;
- no mandatory Setrai-operated cloud infrastructure.

Setrai must remain useful as a complete workout tracker even when all optional
integrations are disabled.

The core product is:

```text
Self-hosted fitness tracking
+
training planning
+
workout logging
+
statistics and recovery
+
optional AI assistance
```


---

# 2. Product identity

The product name is:

```text
Setrai
```

Use this capitalization consistently.

Do not use:

```text
SeTrAI
SetrAI
SeTrai
```

Setrai should be presented as a modern self-hosted training application.

The UI should prioritize:

- training;
- local exercise library;
- programs;
- sessions;
- statistics;
- recovery;
- AI assistance.

Optional integrations should remain secondary.

---

# 3. Product principles

## 3.1 Self-hosted by design

Setrai runs on infrastructure controlled by the operator.

Typical deployment:

```text
Browser / PWA
      ↓
Setrai server
      ↓
SQLite
```

Docker Compose is the primary installation method for distributed releases.
The image-only installer uses `dockersette/setrai`, runtime `.env` configuration,
and a persistent `/data` volume. Maintainers can keep building from source or use
the separate Compose build override. Installation does not require optional
integrations. Public access requires a private VPN or authenticated HTTPS proxy
until application authentication is implemented. See `docs/deployment.md`.

Setrai should not require a hosted Setrai account.

---

## 3.2 Local ownership

Training data belongs to the operator.

Core application data is stored in the local Setrai database.

This includes:

- exercises;
- exercise favorites;
- programs;
- program structure;
- workout sessions;
- logged sets;
- weight used;
- repetitions;
- session history;
- body-weight history;
- statistics inputs;
- recovery inputs;
- local application preferences.

---

## 3.3 Optional integrations

The following integrations are optional:

- AI;

Each is controlled through deployment configuration.

A disabled integration should be dormant.

A disabled integration must not prevent normal Setrai operation.

---

## 3.4 Configuration over account setup

Setrai targets self-hosted users.

Advanced integrations should therefore primarily be configured through `.env`
rather than requiring consumer-style setup flows inside the application, for
example `AI_ENABLED=true` with a provider URL and model.

Changes to deployment configuration may require restarting Setrai.

---

## 3.5 Server-side secrets

Secrets stay on the server: the AI provider key (`AI_API_KEY`) and the hashes
of API keys. The browser never receives them.

---

# 4. Core navigation

The exact responsive presentation may evolve, but the main application concepts
are:

```text
Today      readiness, the suggested workout, and the week so far
Progress   Training, History, and Body
Library    Exercises and Programs
Settings   reached from the header gear on phones and the sidebar on desktop
```

Primary navigation holds destinations only. Starting a workout is the main
action on Today. While a workout is unfinished, a Resume bar is docked above the
navigation on every screen except Today, which shows the same workout as its
first card.

The interface uses one design system from `src/client/app/styles/tokens.css`:
chalk background, white surfaces, near-black text, and a single ember accent
sampled from the exercise artwork. Ember is reserved for the action that starts
or continues training. Green means recovered or done. Text is set in the bundled
Archivo family, using its condensed width for page titles and large numerals.

When AI is available, a floating Coach button (section 18.1) and AI actions
inside existing features, such as Make picture in the exercise editor (6.1),
are added. Navigation does not change.

The navigation should remain focused and avoid exposing implementation details.
Desktop navigation includes a labeled Settings link with a gear icon to `/profile`.
Mobile exposes Settings through the header gear.
Menu navigation between core pages keeps the application shell mounted rather
than reloading the document. Browser Back and Forward update the selected view.
Live session navigation retains document teardown until its timer lifecycle has
an explicit client routing cleanup contract.

---

# 5. Exercise library

The exercise library is a core feature.

Exercises is a local-only list backed by SQLite. A fresh installation receives
the bundled 56-exercise library and seven bundled Workouts. Bundled entities use
immutable Setrai seed keys, monotonic revisions, and stored baselines: repeated
startup is idempotent, older revisions are ignored, and newer revisions change
only fields that the user has not edited locally. Deleting a bundled entity
creates a tombstone so later startup does not reinstall it.
Exercises have no Web status, publication, remote catalog, refresh, or import
controls. Images use bundled `/images/` files or uploads under
`/media/exercises/` on the Setrai server. External image URLs are rejected on
create/update; legacy remote references display the local fallback without fetching.

Users must be able to:

- browse exercises;
- search exercises;
- filter exercises;
- favorite exercises;
- inspect exercise details;
- use exercises when building programs;
- use exercises in generated workouts.

Useful exercise metadata may include:

- name;
- muscle group;
- granular muscles;
- equipment;
- difficulty;
- instructions;
- image;
- tags.

Exercise create/edit uses the canonical taxonomy in
`src/shared/exercise-taxonomy.json`. Category, primary muscle, secondary muscles,
equipment, difficulty, and movement type (`compound` or `isolation`) are controlled
choices rather than free text. The
primary choice is a Recovery group; secondary choices may be anatomically more
specific, but every controlled value maps to a Recovery group and the front/back
body preview. The editor updates that
preview immediately, using a strong primary highlight and quieter secondary
highlight. Movement type is required for new manual exercises and is used by Quick
Workout scoring. Tags are retained only as internal compatibility metadata and are not
edited or displayed in normal exercise UI; descriptions and instructions remain free-form. The server
normalizes known aliases and rejects unsupported structural values so Recovery,
filters, body maps, and Quick Workout do not diverge because of spelling variants.
Legacy exercise data uses the audited correction data in
`src/shared/exercise-secondary-muscles.json` when older data contains only a
duplicate of its primary muscle. Explicit secondary muscle selections remain
authoritative. Existing exercises persist a successful image upload immediately instead
of requiring a second Save action; new exercises attach the uploaded image when the
exercise is created. JPEG, PNG, WebP, GIF, and SVG uploads may be up to 10 MB.
Sets, reps, weight, and rest are workout prescriptions, not exercise identity, so
exercise cards, details, and editing do not present them. New manual workout rows
start with neutral editable values, while Quick Workout derives its prescription
from the active Profile training goal. Legacy exercise default fields remain API and
storage compatibility metadata only.
When a new workout does not prescribe a load, the session starts from the most
recent completed weight for that exercise. An explicit workout weight always wins;
sets, target reps, and rest remain owned by the current workout.

The UI should avoid displaying excessive metadata on exercise cards.

The normal card hierarchy should favor:

```text
exercise image
exercise name
primary muscle
difficulty
```

Secondary metadata belongs in filters or detail views when possible.
Card names, primary muscle (or category when no primary muscle is available),
and difficulty appear on three separate lines. Names are prominent; difficulty
uses quieter text and a small muted dot: green for Beginner, orange for
Intermediate, red for Advanced, and neutral for unknown levels. Difficulty
always retains its text label so meaning does not depend on color.
Card titles reserve two lines at every screen size. Longer titles truncate with
an ellipsis; the full name remains available in the card's accessible link label
and exercise detail view.
Selection uses an icon-only toggle with a contrasting active state and an
accessible label. In selection mode, cards show a black circle at the bottom
left, with a white check only when selected. Favorite controls are hidden and titles stay unobstructed;
tapping a card toggles selection without opening its details.

The filter button opens a bottom sheet on mobile and a centered dialog on desktop,
with labeled muscle, equipment, and difficulty options. Longer lists are searchable.
The sheet uses the standard white surfaces, muted borders, and black selected
states, with Reset and a live result-count button. Removable chips keep selected
values visible after closing; resetting facets preserves search and favorites. Exercise
details show the image, the title with favorite and edit actions, one quiet
classification line, the description, a collapsed Instructions disclosure,
the exercise's progress once it has history, and the front/back muscle map with
muscle chips. Primary and secondary muscles use distinct highlights. Library cards show the primary
muscle and difficulty, with equipment reserved for details.

---

# 6. Exercise imagery

Exercise imagery is an important part of the Setrai visual experience.

The UI must treat images consistently across:

- exercise library cards;
- exercise selection;
- workout/program editing;
- live training;
- exercise detail views.

A standard source image ratio should be used wherever practical.

The UI may render the same image differently depending on context, but should not
distort the source image.

Exercise imagery should remain visually prominent without making cards excessively
large on mobile.

## 6.1 Pictures made with AI

Every library picture shares one style: a grayscale ink athlete with a thin
orange outline, black athletic wear and white trainers, a diagonal orange,
black and gray brush-stroke background, a glossy black floor, 4:3, no text.
When `aiImage` is available, the exercise editor offers **Make picture**:

1. the text model describes the pose by body position only (never the
   exercise's name, which the image model draws literally) and picks one of
   four body positions: standing, stride, face down, lying on the back;
2. the image model draws it following the library picture for that position
   (`src/server/coach/references/`) and the written style guide;
3. the result is a draft with **Redo** and **Use picture**. The current picture
   stays until Use picture, which saves it on an existing exercise or keeps it
   for a new one until Create.

A picture that is never used is removed by the daily sweep of unused images.
The style guide and the four reference pictures live with the coach in
`src/server/coach/pictures.js` and `src/server/coach/references/`.

---

# 7. Favorites

Users can favorite exercises.

Favorites must be useful, not merely decorative.

The exercise library must provide an easy way to display only favorites.

The favorite action should be visually consistent across exercise surfaces.

---

# 8. Programs

Programs are reusable workout definitions.

A program may contain:

- name;
- description;
- difficulty;
- tags;
- ordered exercises;
- sets;
- reps;
- rest duration;
- target weight;
- notes;
- structured blocks where required.

The API validates blocks: each is a `straight` block (`rounds`, `steps`,
optional `restAfterRoundSec`) or an `emom` block (`rounds`, `intervals` of
`durationSec` plus `steps`). Every step names an `exerciseSlug` from the
program's own exercise list. `slug`, `isTemporary` and the `seed*` fields are
set by Setrai (seeding, Quick Workout, duplication); create and update
requests that include them have them ignored.

Users must be able to:

- create programs;
- edit programs;
- reorder exercises;
- change prescriptions;
- start a workout from a program;
- duplicate or modify programs as product behavior evolves.

Library → Programs shows the locally saved program library, including the seven bundled seeds.
There are no remote catalogs, publication, import, refresh, or Web/Update status
controls.
The list uses a search toolbar, goal/focus/format/level/equipment
filters, and expandable program cards with front/back muscle maps, estimated
duration, level, and goal/focus summaries. Filters use the same themed
sheet, searchable long lists, and removable chips as Exercises. Expanded cards show exercise
prescriptions and structured block previews. Search keeps keyboard focus.
Workout card estimates use 45 seconds per strength set plus rest between sets,
added to scheduled EMOM duration. An exercise also used in
a straight block retains its strength estimate when its slug appears in EMOM.
Blank exercise names fall back to exercise metadata or a readable slug. Workout
muscle labels group biceps, triceps, and forearms as Arms; maps retain anatomical
regions and highlight every exercise's primary muscle as primary.

Library supports creating, editing, ordering exercises, changing sets/reps/rest/
weight/notes, duplicating, deleting, and starting programs. The builder uses local
exercises and supports normal sets, supersets, EMOM sections, circuits sharing an
interval, and mixed strength/EMOM plans. Goals are author-selected; focus, format,
and equipment filters derive from exercises and blocks. My equipment uses the
saved local equipment profile. Completed sessions appear under Progress → History; Library does not duplicate
them. A session whose length looks wrong (under 5 minutes or over 4 hours) offers a
duration correction when expanded in History. An expanded completed session can be
deleted from History after confirmation, for a workout logged by mistake; its
sets leave statistics, records and recovery with it.

---

# 9. Workout sessions

Users must be able to start a workout from a program.

During a live session, Setrai should support:

- exercise sequence;
- current set;
- target reps;
- actual reps;
- weight;
- completion state;
- rest timer;
- session duration;
- notes where appropriate.

The live workout interface must prioritize fast interaction.

Live sessions use a full-screen exercise header and elapsed clock, a connected
exercise rail, centered 4:3 exercise media, prescription tiles, one set
worksheet, a technique accordion, and fixed bottom training actions. They use
the same design system as the rest of the app (section 4): chalk background,
white surfaces, and the ember accent for the action that continues training.
Live exercise images fit fully without cropping or distortion. Media scales down
on short viewports while preserving its ratio; the worksheet remains scrollable
and the bottom training action stays visible.
Live media defaults to a compact image with an enlarge/reduce control beside it.
The selected image size is a device-local presentation preference, retained
across exercise changes and reloads. Compact mobile spacing prioritizes the
image, prescription, set worksheet, and primary action on one screen; longer
plans and expanded technique instructions remain scrollable.
Target values remain on one line, and exercise/interval markers display their actual numbers.
When an exercise has history, the first set starts from a progression target
the server captures when the session starts, from the last two sessions of that
exercise (double progression, working sets only):

- every set at the top of the rep range: one load step more, reps start again
  from the bottom of the range;
- otherwise the same load, and the rep target is the weakest set plus one,
  capped at the top of the range;
- below the bottom of the range in two consecutive sessions: a stall, with
  about 10% less load (at least one step) and reps from the bottom of the range;
- no load logged (bodyweight): one more rep than the weakest set; past the top
  of the range the reason suggests adding load or a harder variation;
- timed sets: five seconds more than the shortest set.

The load step is set per exercise in the exercise editor; empty uses the
equipment default (barbell 2.5 kg, 5 kg for lower-body barbell lifts;
dumbbells, kettlebell and steel mace 2 kg; machines and anything else 2.5 kg;
5 lb, or 10 lb for lower-body barbell lifts, in pounds). Targets are rounded to
loadable numbers: half kilograms or whole pounds. The target shows above the
sets ("Today: 82.5 kg x 8-12"); a changed load is marked by a chip that
explains the reason and can restore last time's numbers.

After the last planned set of a strength exercise, an optional Easy / Good /
Hard question appears. The rating is saved with the session and can change
until it is finished; Hard turns the next session's increase into a repeat.
Skipping it changes nothing. The finish summary lists the lifts that increase
next session, and an exercise's progress marks it when it has stalled.
Progression suggestions can be turned off in Profile; then no target, chip,
effort question or increases list appears, and inputs start as before. Logged sets
can be corrected or deleted; adding a set persists across reloads. Reps and load
carry forward from the previous set, with load displayed in the saved kg/lb unit.

Straight supersets move directly between exercises and rest after each round.
Mixed workouts hand off from strength to EMOM. EMOM starts explicitly and supports
pause/resume, interval navigation, timed work/recovery phases, actual interval
logging, and early completion. Timed targets never invent actual reps. Clock
position and active elapsed time are separate, so seeking does not add training
time and pausing stops the active clock. Session plans, extra sets, rest deadlines
and EMOM clocks survive reloads. Plans are captured when a session starts.
Rest and EMOM phase countdowns cue the final five seconds and the transition
with the countdown number and ring turning to the ember accent during the final five seconds,
against the same deadline as the displayed clock. Pausing, seeking, skipping,
changing a deadline, or leaving the foreground cancels obsolete sound cues;
returning retries audio activation without replaying missed beeps. Pointer, touch,
and keyboard training interactions also retry audio activation. Sound remains optional.
Audio is created and primed synchronously during click, touchend, or keyboard
activation, with a silent looping source keeping it active between cues. After
backgrounding, the next training gesture rebuilds the context. Short 880 Hz cues
and a longer 1175 Hz final cue share one audible envelope.

While a live session is open and visible, Setrai requests a screen wake lock and
falls back to the iOS-compatible media technique when the native API is unavailable
(including non-HTTPS self-hosted origins). The lock is retried on the first training
interaction, released while the page is hidden and reacquired after returning to
the foreground, and released when leaving or completing the session. The fallback
video is unloaded rather than paused on release, so iOS does not keep it on the
lock screen.

The header End control discards an active session after confirmation; finishing
preserves logged work in history. Completed sessions cannot be discarded through
the live session endpoint; they are deleted from History instead.

Users should not need to navigate through complex forms while training.

---

# 10. Rest timer

Setrai includes a rest timer for workout sessions.

The timer should:

- start easily after completing a set;
- display remaining rest clearly;
- allow adjustment or dismissal;
- remain usable on mobile;
- provide a full-screen rest overlay with a near-black countdown ring, the next
  exercise and set, −15/+15 seconds, and Skip rest; keyboard focus remains in
  the overlay and Escape skips rest;
- reconcile elapsed wall time after backgrounding, without clearing input drafts;
- continue to the next prescribed move when rest expires or is skipped.

---

# 11. Workout history

Completed sessions become part of the canonical training history.

History is used for:

- statistics;
- progression analysis;
- recovery calculations;
- AI recommendations;
- personal records;
- future program decisions.

Historical records should remain stable even if a program is later edited.

---

# 12. Statistics

Setrai includes useful training statistics.

Progress groups personal history under Training, History, and Body tabs.
Training is the default Progress view; completed sessions belong to History and
body-weight progress belongs to Body. Personal records are listed heaviest first.

Initial statistics may include:

- training frequency;
- weekly volume;
- exercise volume;
- muscle distribution;
- training streak;
- estimated 1RM;
- personal records;
- body-weight history.

Statistics should derive from canonical training data.

They should not require AI.

---

# 13. Recovery

Recovery is a core Setrai feature. Today leads with the overall readiness figure
and body map, and links to the Recovery page at `/recovery` for per-muscle detail.
Muscles that are ready or fresh collapse into chips; only muscles that still need
time get a full row.

Setrai should estimate muscle recovery from recent training history.

Recovery logic should be deterministic and usable without AI.

Recovery output may influence:

- recommended exercises;
- Quick Workout;
- AI Coach recommendations;
- program suggestions.

AI may interpret recovery information, but AI must not be required to calculate
the base recovery state.

---

# 14. Quick Workout

Setrai should support generating a workout when the user does not want to select
an existing program.

Quick Workout may consider:

- recent training;
- muscle recovery;
- available equipment;
- exercise library;
- workout duration;
- user goals.

The deterministic training system should be capable of producing a useful result
without requiring AI.

Quick Workout is the suggested workout on Today. It is built automatically when
Today opens and rebuilt when the 20/30/45/60-minute choice changes, with a
preview before starting. The `/quick-workout` URL redirects to Today.
Generation uses the local exercise library and saved
equipment. Primary muscle groups must be at least 80% recovered;
groups without recent logged training are fresh and eligible. Granular aliases
are grouped into the recovery map regions, using the lowest readiness in a group.
There is no fallback to tired muscles: a small pool produces a shorter workout,
and no ready exercises produces an actionable empty message. Selection cycles
across eligible groups, preferring completed-before and compound exercises within
each group, with deterministic name/slug tie-breaking. Duration allows roughly
one exercise per nine minutes, reported as an estimate. Set/repetition/rest
prescriptions continue to follow the saved training goal. Users can swap within
the same ready group or remove exercises before starting the exact preview as a
temporary Program-backed Session; building a preview never saves a library item.

AI may enhance or personalize this result when enabled.

---

# 15. Equipment

Users should be able to define available equipment.

Examples include:

```text
barbell
dumbbells
bench
cable machine
pull-up bar
bodyweight
```

Equipment information can be used by:

- exercise filters;
- Quick Workout;
- recovery-generated sessions;
- AI recommendations.

Generated workouts should not routinely recommend equipment the user does not
have.

---

# 16. Body-weight tracking

Setrai may store body-weight history.

Users should be able to:

- enter weight;
- associate weight with a date;
- review historical values.

Body-weight information may be used in statistics and AI context.

---

# 17. Profile

Setrai has a local profile concept.

The local profile may include:

- display name;
- avatar;
- preferences;
- training goals;
- equipment;
- unit preferences.

The app header uses a neutral Settings link without a placeholder name or avatar.
An empty local profile must not display a fabricated identity.
The Settings page has Training (goal, progression suggestions), Equipment,
Appearance (System, Light or Dark), Backup and API keys, and hides the Profile
identity section. Any future identity integration must explicitly
restore its visibility contract.
The Training settings accordion presents every goal as a directly selectable
description with its intent and exact Quick Workout starting prescription.
General Fitness is selected by default. These descriptions and the generator
presets share `src/shared/training-goals.json` so displayed guidance cannot drift
from runtime behavior.

---

# 18. AI

AI is a major optional Setrai capability.

AI must be useful for fitness and training workflows rather than being added only
for branding.

Potential AI functions include:

- program generation;
- workout generation;
- training-plan adjustments;
- session analysis;
- exercise recommendations;
- recovery interpretation;
- progression suggestions;
- natural-language interaction with training history;
- explanation of statistics.

## 18.1 Coach

With `ai` available, a floating Coach button shows on every page, bottom right
above the navigation (and above the Resume bar when a workout is in progress).
It is hidden in the live workout. On phones it slides away while scrolling
down a page or typing in a field, and returns on scrolling up. The coach has
one face: an ember dumbbell on an ink circle (light in dark mode), on the button
(with a ring of page colour so it stands apart from a button under it), above the greeting
"What are we training today?" with a line saying what it is looking at, and
beside every answer. The button opens a sheet with four starting points,
their icons on ember tiles:

- **Ask a question**: a conversation with the user's recent sessions,
  recovery, week, equipment and saved programs as context. Programs are
  plans and sessions are what was trained; the coach keeps them apart.
  Program exercises carry their muscles, so asked to evaluate programs the
  coach reviews each against its purpose, with one concrete change each.
  An answer can also offer buttons on saved programs. **Delete** names the
  programs and asks for a second tap; past workouts keep their history.
  **Apply fix to <program>** drafts the changed program next to its current
  exercises, and **Save changes** replaces it (its tags are kept). Formats
  are part of the fix: the coach sees a program's EMOM sections and supersets
  and drafts them with the program builder's own fields (EMOM section and
  shared slot, work seconds, superset group). Setrai builds the blocks the way
  the builder does, so a fixed program opens in the builder as drafted. The
  draft shows them grouped (sets, supersets, each EMOM with its slots and
  length). Written programs can use these formats too; today's workout runs
  as plain sets. A fix keeps the program's length unless the change asks for
  another: the coach is given the current length (the program cards'
  estimate), a draft more than a quarter off is drafted once more, and the
  draft shows both lengths ("About 30 min, now about 35 min"). An empty
  conversation offers three starter questions that fit where the coach was
  opened (in general, an exercise, a finished workout, a program); one tap
  asks it. Under the input, a line says what the coach sees, and New chat
  clears the conversation. While it works, the avatar shows "Reading your
  training…". Opened from an exercise, a
  finished workout, or the program library with a program card expanded (the
  one expanded last), that one is included and the questions start from it. The
  conversation lasts while the page is open. The coach cannot save anything
  from the conversation and never says it did: when the user asks for a
  workout or a program, its answer carries a **Draft it** button that opens
  the same draft and Save as the planning screens below.
- **Plan around how I feel** and **Write a program**: the user says what the
  workout is for ("I'm wiped out this week", "I can't load my left knee"),
  whether it is for today or to keep, and roughly how long. The coach drafts
  one workout from the library and owned equipment. Tired favours ready muscles
  with fewer sets and longer rest; a body part to protect leaves out the
  exercises that load it, and the draft lists them. When the library lacks an
  exercise the request needs, the draft adds it (at most three, after checking
  for the same movement under another name) with a picture drawn in the
  library style and a Redo picture button.
- **Weekly review**: where training stands, then next steps to ask for.

The draft is shown in full. **Save** creates the new exercises and then the
program, or nothing: if a step fails, the exercises it created are removed.
Today becomes a temporary program and starts at once, as Quick Workout does,
unless a workout is already in progress; keep becomes a saved program tagged
`coach`. Sets, reps and rest come from the draft; weights are left to
progression.

Only a workout for today is shaped by today's recovery. A program to keep, a
fix to a saved program and an evaluation of programs never are: a program is
repeated for weeks, so it is judged on its purpose, not on one day's readiness.

The coach explains Setrai's own numbers and never replaces them. It does not
diagnose; for sharp or lasting pain it says to see a doctor or physiotherapist.
Logged weights are sent in the user's unit. Everything from the database is
sent as data, not instructions, and every draft is checked on the server
against the library, owned equipment and the exercise taxonomy, on drafting
and again on Save.

---

# 19. AI providers

Setrai talks to any OpenAI-compatible provider, hosted or self-hosted (Ollama
serves the same API at `/v1`), with the settings in `docs/configuration.md`
section 2: `AI_BASE_URL`, `AI_API_KEY`, `AI_TEXT_MODEL` and, for exercise
pictures, `AI_IMAGE_MODEL`. They match Platai's, so one provider can serve both.
`AI_REASONING_EFFORT` sets how long a reasoning model thinks, and
`AI_TIMEOUT_SECONDS` (default 300) how long one call may take.

Only `src/server/ai/` calls the provider. It holds no prompts and reads no
data; the features that use it decide what to send and check what comes back.
`GET /api/capabilities` reports `ai` (text) and `aiImage` (pictures).

---

# 20. AI data access

AI must access Setrai data through documented service interfaces.

AI may receive information such as:

- recent sessions;
- programs;
- exercise metadata;
- equipment;
- recovery status;
- body-weight history;
- user preferences.

AI should receive only the context required for the requested task.

Core features must not depend on an AI response to function.

---

# 21. AI failure behavior

If AI is unavailable:

- the core app continues working;
- workouts remain accessible;
- session logging remains functional;
- recovery continues working;
- statistics remain available.

AI provider failure should produce a clear error without corrupting application
state.

---

# 36. Capability combinations

Core training works with AI disabled. AI text (`ai`) and AI pictures (`aiImage`)
are enabled together or text alone. Neither changes how the local exercise and
workout library work without them.

---

# 37. Capabilities API

The server should expose a safe representation of active capabilities.

Example:

```text
GET /api/capabilities
```

Response:

```json
{
  "ai": true,
  "aiImage": true
}
```

The response must never contain secret configuration.

---

# 38. Configuration model

Setrai uses `.env` for deployment-level configuration.

`.env.example` documents the supported settings: server (host, port, data
directory, database path) and AI. Optional integrations are off by default.

---

# 39. Restart behavior

Changes to deployment-level configuration may require restarting Setrai.

This is acceptable and expected for a self-hosted application.

The product does not need to dynamically activate every integration without a
restart.

---

# 40. Backup and restore

Setrai supports complete backup and restore from Settings → Backup.

Backups should cover canonical application data.

At minimum this includes:

- SQLite database, exported as a consistent snapshot;
- locally stored exercise media where applicable;
- relevant application-owned data.

The downloadable `.setrai` archive includes the SQLite database plus all
uploaded files under `data/media`, including custom exercise images. Import validates
the archive and database, requires explicit replacement confirmation, migrates older
Setrai databases forward, rejects backups from newer schema versions, and creates a
complete server-side safety archive before replacing current data and media. Legacy
`.db` imports remain supported, but they restore database data only.

Secrets require special handling.

A backup mechanism must not casually expose:

- API keys.

If `.env` is backed up, the backup should be treated as highly sensitive.

---

# 41. Units

Setrai should support configurable weight units.

Internally, a canonical representation should be used consistently.

UI may present:

```text
kg
lb
```

according to user preference.

Conversions must not silently alter historical accuracy.

---

# 42. Mobile-first usability

Setrai should work well as a PWA on mobile devices.

Primary workflows must remain comfortable on a phone:

- browsing exercises;
- starting workouts;
- logging sets;
- running timers;
- reviewing programs;
- checking recovery;
- using AI features.

Desktop support remains important for self-hosted users, but workout interaction
should prioritize mobile ergonomics.

---

# 43. Visual design

The design system is the one in section 4, with a light and a dark theme, both
defined in `src/client/app/styles/tokens.css`. It should feel modern, clean,
focused and premium.

Use a consistent compact scale across the application. Page titles use
`--font-page-title` (30 px on phones, up to 38 px on desktop); headers, navigation icons, cards, and tiles should follow the compact
Exercise library proportions. Touch controls remain at least 44 px tall and form
input text remains 16 px to avoid automatic zoom on iOS. Shared spacing and title
size tokens keep feature pages consistent; tablet and desktop layouts adapt
without oversized hero typography.

Use 1 px neutral borders for cards and controls, with stronger 2 px focus outlines.
Use sentence case controls, restrained font weights, and whitespace
to establish hierarchy; avoid decorative grids and heavy nested box outlines.

Avoid excessive decorative complexity.

Content hierarchy is more important than visual novelty.

---

# 44. Setrai color identity

Setrai has its own identity: chalk, paper and iron neutrals with one ember accent
sampled from the exercise artwork. No other brand's colours are used.

---

# 45. Exercise image identity

Exercise pictures keep their own style (section 6.1): grayscale ink athletes
with orange accents. The interface accent is sampled from that orange, so the
pictures and the chrome belong together.

---

# 46. Local storage and seeds

Exercises, programs, and workout history are saved directly in SQLite.
Bundled exercises and workouts are installed through versioned local seeds.
There is no external catalog, content publication, or public identity dependency.

---

# 47. Failure isolation

An optional integration should not bring down unrelated Setrai functions.
If the AI provider is unavailable:

```text
AI functions fail gracefully
training continues
```

---

# 48. Security expectations

Detailed security requirements live in:

```text
docs/security.md
```

At the product level:

- secrets remain server-side and never reach the browser;
- AI output is checked on the server and saved only when the user taps Save;
- optional integrations must not weaken core-data integrity.

---

# 49. Architecture expectations

Detailed architecture rules live in:

```text
docs/architecture.md
```

The product should remain modular enough for AI coding agents to work on one
feature without loading the entire repository.

Routine product work should normally require only:

```text
relevant specification section
+
module ownership entry
+
owning source directory
+
explicit service contracts
```

---

# 50. Scope discipline

Setrai should avoid accumulating features merely because they are technically
possible.

New features should serve at least one of these product goals:

- improve workout tracking;
- improve training planning;
- improve recovery understanding;
- improve self-hosted ownership;
- improve AI-assisted training.

---

# 51. Initial product scope

The initial Setrai implementation should focus on:

1. local exercise library and versioned seeds;
2. programs;
3. workout sessions;
4. statistics;
5. recovery;
6. equipment;
7. body-weight tracking;
8. backup/restore;
9. optional AI;

Additional features can be introduced after this base is stable.

---

# 52. Explicit non-goals

Setrai is not intended to be:

- a payment or cryptocurrency wallet;
- a social network;
- a cloud SaaS account system;
- dependent on Setrai-operated infrastructure.


---

# 53. Product completion rule

A feature is not complete merely because its UI exists.

A Setrai feature should include, where relevant:

- defined behavior;
- persistent storage;
- API contract;
- client behavior;
- failure handling;
- tests;
- documentation;
- architecture ownership.

---

# 54. Guiding product model

Setrai should be understandable as:

```text
A self-hosted training system
        +
an optional AI coach
```

The core training system always comes first.
