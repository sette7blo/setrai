# Setrai Security Model

What Setrai protects, from whom, and the rules code must follow. Read this
before touching configuration, API keys, uploads, backups, the AI features or
anything that renders user data.

---

## 1. Trust model

Setrai is a single-user app on a network the operator controls (home LAN, VPN,
or behind an authenticating reverse proxy). It has no login and no user
accounts.

Trusted: the server process, the SQLite database, the data directory, `.env`,
and the host.

Not trusted:

- the browser with any secret;
- any request body, query parameter or file, from any client;
- uploaded images and backup archives;
- AI output, and anything the AI provider returns.

The rule: the browser asks, the server acts, secrets stay on the server.

---

## 2. Secrets

- Secrets come only from the environment: `AI_API_KEY`. API keys are stored
  only as hashes (section 3).
- They are never committed, never returned to any client, never logged, never
  written to the database or a file, and never part of an error message or a
  backup. `src/server/ai/client.js` removes the key, and anything shaped like
  one, from provider error messages.
- `.env` and `.env.*` are gitignored; the `.env.example` files hold
  placeholders only.
- `GET /api/capabilities` returns booleans, never configuration values.
- `npm run check` fails if client code names a server secret.
- Nothing in `public/` or the built client may contain a secret: everything
  there is readable by any browser.

---

## 3. API keys

- Generated server-side (`setrai_` plus 32 random bytes, base64url), shown once
  at creation, stored as a SHA-256 hash with a short visible prefix.
- A request carrying `Authorization: Bearer ...` must carry a valid key, or it
  gets `401`. A request without the header is allowed: the trust boundary is
  the network (section 1). Keys identify other apps; they do not restrict
  access. Details: `docs/architecture.md` section 12.
- Revoking a key takes effect on the next request.

---

## 4. Cross-site requests

- A write (`POST`, `PATCH`, `PUT`, `DELETE`) to `/api/` from a browser on
  another site gets `403`, using the `Sec-Fetch-Site` header browsers set and
  pages cannot forge (`src/server/shared/http.js`).
- A non-empty JSON body needs a JSON content type (`415` otherwise), which a
  cross-site page cannot send without a CORS preflight. Setrai never grants
  CORS.
- Non-browser clients (scripts, the Omarchy plugin) do not send
  `Sec-Fetch-Site` and are unaffected.

---

## 5. Request validation

- Every body, query parameter and upload is validated in the owning feature
  before it reaches a repository: types, lengths, ranges, known taxonomy
  values. Invalid input is `400` with a clear message, never `500`.
- JSON bodies are limited in size (`413`) and must be objects.
- Fields Setrai owns (`slug`, `isTemporary`, the `seed*` fields) are ignored in
  write requests.

---

## 6. Uploads and media

- Exercise images: JPEG, PNG, WebP, GIF or SVG, checked by content (magic
  bytes), at most 10 MB. Stored under `<data>/media/exercises/` with a
  server-generated name; no client path reaches the filesystem.
- Media requests accept only plain file names inside the media directory;
  anything else, including path traversal, is refused.
- Uploaded media is served with a sandboxing `Content-Security-Policy` and
  `X-Content-Type-Options: nosniff`, so an SVG cannot run script.
- External image URLs are rejected; old remote references show the local
  fallback without being fetched.
- Uploads nothing references are deleted after 24 hours.

---

## 7. Rendering

- User data (exercise and program names, notes, descriptions) and AI output
  are inserted as text (`textContent`, attributes), never as HTML.
- `innerHTML` is used only for markup Setrai builds from fixed values (icons,
  body maps, numbers). Share images draw text on a canvas.

---

## 8. AI

- The provider URL, key and models come from `.env`; the browser never talks
  to the provider. Only `src/server/ai/` calls it.
- A feature sends only the data its task needs: profile preferences, recent
  sessions, recovery, statistics, programs and exercises for the coach; the
  exercise fields for a picture. API keys, settings and secrets are never sent.
- Data from the database is sent as data, not instructions.
- AI output is untrusted input: parsed, checked on the server against the
  library, owned equipment and the taxonomy, and saved only when the user taps
  Save (checked again then). A failed Save removes what it created.
- Every call has a timeout (`AI_TIMEOUT_SECONDS`, default 300 s). A provider
  failure is `502` or `504` and changes no data.
- Tests use fake providers; they never call a paid API.

---

## 9. Errors and logging

- `500` responses say "Internal server error" and nothing more; the details go
  to the server log.
- Logs never contain secrets, API keys, `Authorization` headers, full request
  bodies or uploaded files.

---

## 10. Backups and restore

- A `.setrai` backup holds the database (including API key hashes) and
  `data/media`. It never contains `.env`. Downloads are sent with `no-store`.
- Backups are personal training data; the operator stores them privately.
  `.env` is backed up separately, as secret material.
- Restore needs the confirmation header `X-Setrai-Restore-Confirm: replace`.
  Before replacing anything it checks the archive manifest, the unpacked size
  limit, media paths (no traversal), the SQLite header and integrity, the
  Setrai tables, the schema version (newer ones are refused) and foreign keys.
- Restore first saves the current data as a safety archive under
  `data/backups/`; the newest five are kept.

---

## 11. Container

- The image runs as the `node` user with a read-only root filesystem; only
  `/data` and a small `/tmp` are writable. All capabilities are dropped and
  `no-new-privileges` is set.
- The image contains no `.env`, no `.git` and no development dependencies
  (checked by `npm run test:docker`). Secrets are supplied at runtime.
- The public compose file publishes on `127.0.0.1` by default; exposing Setrai
  on the LAN is an explicit choice of the operator.

---

## 12. Network exposure

Setrai has no login. Keep it on a trusted LAN or VPN, or put an authenticating
reverse proxy with HTTPS in front of it. Do not forward its port to the
internet. HTTPS is also needed for the full PWA experience on iOS.

---

## 13. Changing a boundary

A change to secret handling, trust boundaries, API keys or what the browser
receives updates this file, `docs/architecture.md` and `docs/modules.md` in the
same pull request, and adds a test for the new rule.
