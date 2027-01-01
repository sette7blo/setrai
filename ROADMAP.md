# Setrai Roadmap

Direction and sequence only. **Detail lives in GitHub Issues**:
[open issues](https://github.com/sette7blo/setrai/issues).

- This file answers *what order, and where are we?*
- An issue answers *what exactly, in which files, and how do we know it works?*

Neither duplicates the other. If a line here needs a paragraph, it needs an issue.

Product spec: [`docs/instruction.md`](docs/instruction.md). Where code lives:
[`docs/modules.md`](docs/modules.md). Read [`AGENTS.md`](AGENTS.md) first.

## Working agreement

Work is tracked as issues using the **Agent task** template:

| Label | Meaning |
|---|---|
| `needs-spec` | Captured, not yet actionable. Needs a brief before anyone codes. |
| `ready` | Spec'd well enough to start with no other context. |
| `priority: high` / `medium` / `low` | Ordering within `ready`. |
| `idea` | Not committed to. May never be built. |

Start a session with `gh issue list --repo sette7blo/setrai --label ready`. One
issue, one PR, squash-merged with `Closes #N`. `[Unreleased]` in
`CHANGELOG.md` is what the next release ships.

## Where we are

**Released:** up to `v0.15.1` (see the table below and `CHANGELOG.md`). Each
tag publishes a GitHub Release and versioned Docker Hub images.

**Next:** nothing scheduled. The `setrai-omarchy` plugin drops its agent coach
now that Setrai has its own (sette7blo/setrai-omarchy#26); Setrai itself needs
no change for that.

## Sequence

| Milestone | Scope | Status |
|---|---|---|
| `v0.1.0` | Workouts, exercise library, program builder, live sessions, statistics, recovery | released |
| `v0.2.0` | Local seeds instead of remote discovery, clean-up, release pipeline | released |
| `v0.3.0` | Backup and restore, bundled artwork, screen wake in live sessions, Quick action, Home and Library | released |
| `v0.4.0` - `v0.7.1` | Design system polish: type scale, layouts, desktop width, share images, dark theme, contrast | released |
| `v0.8.0` - `v0.9.0` | API keys for other apps; the Omarchy snapshot added, then removed for the plain REST API | released |
| `v0.9.1` - `v0.11.0` | Audit fixes: crashes, cross-site writes, input validation, full-history statistics, profile time zone week | released |
| `v0.12.0` | Progression targets from the server, set ratings, deleting a workout | released |
| `v0.13.0` | Optional AI: the coach, Make picture, Platai-style AI settings | released |
| `v0.14.0` - `v0.14.2` | Coach reasoning effort and timeout, objective program reviews, waiting state; display fixes; unused auth settings removed | released |
| `v0.15.0` - `v0.15.1` | The coach follows the program card that is open; its avatar, greeting and starter questions | released |

## Standing constraints

- Every web app action is a REST endpoint; other apps use only those.
- Every feature works with AI disabled; AI is configured only on the server.
- SQLite is the source of truth; figures are calculated on the server, never
  in the client or another app.
- Source files stay under 400 lines; `npm run check` enforces the boundaries.
