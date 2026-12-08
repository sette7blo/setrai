# Setrai Configuration

Every setting Setrai reads from the environment, what it does and its default.
`src/server/config/config.js` parses them once at startup into one config
object; features receive the part they need and never read `process.env`.
Every change needs a restart (`docker compose up -d --force-recreate --wait`
in Docker; `restart` alone keeps the old environment).

`.env.example` (source checkout) and `deploy/.env.example` (Docker install) list
the same settings with placeholders. The real `.env` is gitignored, never
committed and kept private (`chmod 600`).

What a user changes in the app (goal, equipment, units, time zone, theme,
favorites) lives in SQLite, not in `.env`.

---

## 1. Server

| Variable | Default | Meaning |
|---|---|---|
| `SETRAI_HOST` | `0.0.0.0` | Interface the HTTP server listens on |
| `SETRAI_PORT` | `3000` | HTTP port; an invalid value stops startup |
| `SETRAI_DATA_DIR` | `./data` | Database, uploaded media and restore safety backups |
| `SETRAI_DB_PATH` | `<SETRAI_DATA_DIR>/setrai.db` | The SQLite file |

`npm start` loads `.env` when it exists; variables already set in the shell
win.

---

## 2. AI (optional)

AI is off unless `AI_ENABLED=true` and a base URL and text model are set. Any
OpenAI-compatible endpoint works: a hosted provider, or a local Ollama
(`http://<host>:11434/v1`). The names match Platai's, so one provider key can
serve both apps. Core training never needs AI.

| Variable | Default | Meaning |
|---|---|---|
| `AI_ENABLED` | `false` | Master switch |
| `AI_BASE_URL` | empty | OpenAI-compatible base URL, ending in `/v1` (for example `https://api.x.ai/v1`) |
| `AI_API_KEY` | empty | Secret, sent as a Bearer token. Empty for a local provider without a key |
| `AI_TEXT_MODEL` | empty | Chat model for the coach. A reasoning model gives much better reviews and drafts |
| `AI_IMAGE_MODEL` | empty | Image model for exercise pictures; empty turns pictures off |
| `AI_REASONING_EFFORT` | empty | `low`, `medium` or `high`: how long a reasoning text model thinks. Lower is faster with less depth. Empty uses the provider's default; a model that does not accept it answers with an error. Anything else is ignored |
| `AI_TIMEOUT_SECONDS` | `300` | How long one provider call may take before "The AI service did not answer in time" (`504`). Whole seconds; anything else means the default |

The text model is called with `POST /chat/completions` and a JSON answer.
Pictures use `POST /images/generations`, or `POST /images/edits` with the
reference picture as a JSON data URL (not multipart) and `aspect_ratio: "4:3"`,
the form xAI's image models take. A provider that only accepts multipart edits
cannot make exercise pictures.

Settings from earlier versions (`AI_PROVIDER`, `AI_MODEL`, `OLLAMA_URL`,
`SETRAI_AUTH_ENABLED`, `SETRAI_AUTH_PASSWORD`) are ignored and can be deleted.

---

## 3. Capabilities

`GET /api/capabilities` returns only booleans, never settings:

```json
{ "ai": true, "aiImage": true }
```

- `ai`: `AI_ENABLED=true` and `AI_BASE_URL` and `AI_TEXT_MODEL` are set;
- `aiImage`: `ai`, and `AI_IMAGE_MODEL` is set.

They say the provider is configured, not that it is reachable. A call to an
unconfigured feature is `503`; a provider failure is `502` (`504` on a
timeout) and changes nothing. The server checks the capability on every AI
route; hiding a button in the client is only for the user.

---

## 4. Docker

The Docker install uses `deploy/compose.yaml` and a `.env` in an empty folder
(see `docs/deployment.md`). Compose sets the server variables to the container
layout (`SETRAI_HOST=0.0.0.0`, `SETRAI_PORT=3000`, `SETRAI_DATA_DIR=/data`,
`SETRAI_DB_PATH=/data/setrai.db`) and reads three more from `.env`:

| Variable | Default | Meaning |
|---|---|---|
| `SETRAI_IMAGE` | `dockersette/setrai:latest` | Image to run; pin a version (`dockersette/setrai:0.14`) or a digest for controlled updates |
| `SETRAI_HTTP_PORT` | `3000` | Port published on the host |
| `SETRAI_BIND_ADDRESS` | `127.0.0.1` | Host address to publish on; `0.0.0.0` or a LAN/VPN address to reach Setrai from other devices |

Data lives in the `setrai_data` volume at `/data`. Setrai has no login: keep it
on a trusted network or VPN, or behind an authenticating HTTPS reverse proxy.
