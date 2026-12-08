# Setrai Agent Instructions

Setrai is designed to be maintained with AI coding agents. Keep changes local,
modular, and easy to understand without loading unrelated parts of the repository.

## Before making changes

`ROADMAP.md` says what comes next; the work itself is a GitHub issue.

1. Read the issue. Its "Out of scope" section is binding.
2. Read the relevant section of `docs/instruction.md`.
3. Read the matching ownership entry in `docs/modules.md`.
4. Read only the owning feature and its documented dependencies.
5. Follow the boundaries defined in `docs/architecture.md`.
6. Follow the security rules in `docs/security.md` when working with secrets,
   authentication, or external services.

Do not scan unrelated feature directories unless the requested change genuinely
crosses those boundaries.

## Architecture rules

- Prefer source files between 100 and 300 lines.
- 400 lines is the normal maximum for handwritten source files.
- If a modified file is already above the limit, it may shrink or remain stable,
  but it must not grow without a documented reason.
- Do not create large generic files such as `utils.ts`, `helpers.ts`, `common.ts`,
  or `misc.ts` that collect unrelated behavior.
- Keep feature logic inside the feature that owns it.
- Features must communicate through documented interfaces or service contracts.
- Do not import another feature's internal implementation directly.
- Database access must go through the database/repository layer.
- Client code must never receive server secrets.
- AI integrations must remain optional capabilities and must
  not become required dependencies of the core training application.

## Feature boundaries

The major server features are:

- `src/server/exercises/`
- `src/server/programs/`
- `src/server/sessions/`
- `src/server/statistics/`
- `src/server/recovery/`
- `src/server/ai/`

The major client features are:

- `src/client/exercises/`
- `src/client/workouts/`
- `src/client/statistics/`
- `src/client/profile/`

Use `docs/modules.md` to determine ownership before modifying code.

## Configuration

Deployment configuration belongs in `.env` and is documented in
`docs/configuration.md`.

Optional integrations must be disabled by default unless the specification says
otherwise.

Secrets such as provider API keys:

- must never be committed to Git;
- must never be returned to the browser;
- must never be written to logs;
- must never appear in errors or debug output.

## Documentation

`docs/instruction.md` is the authoritative product specification.

If implementation behavior conflicts with the specification, do not silently
change the intended behavior. Update the implementation to match the specification
or explicitly update the specification as part of the change when the requested
work changes product behavior.

Update `docs/modules.md` when module ownership or dependencies change.

Use `docs/decisions/` for major architectural decisions that need durable rationale.

## Testing

Before completing a change, run:

```bash
npm run check
```

A change is not complete if architecture checks, tests, type checks, or the build
are failing.

Add or update tests for behavior changes.

## Versions

Release versions come from git tags (`vX.Y.Z`); CI turns a tag into the
versioned Docker image tags. The app does not read a
`VERSION` file, so none is baked into the image, and the `version` in
`package.json` is unused and stays `0.0.0`.

## Scope discipline

Prefer the smallest change that correctly solves the requested problem.

Do not perform unrelated refactors, renames, dependency changes, or cleanup unless
they are necessary for the requested work.

When a task touches multiple features, identify the owning feature first and keep
cross-feature changes behind explicit contracts.