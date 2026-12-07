# Setrai Configuration

## 1. Purpose

This document defines Setrai deployment configuration.

Setrai uses environment variables for deployment-level settings such as:

- server configuration;
- database location;
- authentication;
- AI providers;
- networking;
- optional capabilities.

The canonical example configuration lives in:

```text
.env.example
```

This document explains what each variable means and how it should be used.

---

# 2. Configuration principles

Setrai follows these rules:

- deployment-level configuration belongs in `.env`;
- secrets stay server-side;
- optional capabilities are explicitly enabled;
- disabled capabilities should remain dormant;
- the browser never reads `.env` directly;
- configuration is validated at startup;
- configuration changes may require restarting Setrai.

The server should load and normalize configuration into a typed configuration object.

Avoid reading `process.env` throughout unrelated modules.

Preferred:


---

# 3. Example configuration

A complete configuration may look like:


This is illustrative.

`.env.example` is the authoritative list of supported configuration keys once implementation begins.

---

# 4. Core Setrai configuration

## `SETRAI_HOST`

Example:

```env
SETRAI_HOST=0.0.0.0
```

Defines the network interface the Setrai HTTP server listens on.

Recommended Docker default:

```text
0.0.0.0
```

This value is not secret.

Restart required:

```text
Yes
```

---

## `SETRAI_PORT`

Example:

```env
SETRAI_PORT=3000
```

Defines the internal HTTP server port.

`npm start` loads `.env` when present. To use a different local port, set
`SETRAI_PORT=3001` in `.env` and restart the server. Environment variables
already set in the shell take precedence over `.env` values.

This value is not secret.

Restart required:

```text
Yes
```

---

## `SETRAI_DATA_DIR`

Example:

```env
SETRAI_DATA_DIR=/data
```

Defines the persistent application-data directory.

It may contain:

- SQLite database;
- exercise images;
- imported media;
- application-owned persistent files.

This directory should normally be mounted as persistent storage in Docker.

This value is not itself secret, but the contents of the directory may contain sensitive data.

Restart required:

```text
Yes
```

---

# 5. Database configuration

The initial Setrai architecture uses SQLite.

The primary database should normally live under:

```text
SETRAI_DATA_DIR
```

For example:

```text
/data/setrai.db
```

If a dedicated database-path variable is introduced, use:

```env
SETRAI_DB_PATH=/data/setrai.db
```

The application should provide a sensible default derived from `SETRAI_DATA_DIR`.

---

## `SETRAI_DB_PATH`

Optional.

Example:

```env
SETRAI_DB_PATH=/data/setrai.db
```

Defines the SQLite database file explicitly.

Default:

```text
<SETRAI_DATA_DIR>/setrai.db
```

Secret:

```text
No
```

Restart required:

```text
Yes
```

---

# 6. Authentication

Setrai may support application-level authentication.

Authentication is separate from:

- the user's fitness profile;

---

## `SETRAI_AUTH_ENABLED`

**Not implemented yet: this setting has no effect.** Setrai has no login; see
the API keys note under Deployment and keep Setrai on a trusted network.

Example:

```env
SETRAI_AUTH_ENABLED=false
```

Controls whether Setrai requires application authentication.

Recommended default:

```text
false
```

for initial local/private-network deployments.

When Setrai is intentionally exposed beyond a trusted network, authentication should be enabled.

Secret:

```text
No
```

Restart required:

```text
Yes
```

---

## `SETRAI_AUTH_PASSWORD`

**Not implemented yet: this setting has no effect.**

Example:

```env
SETRAI_AUTH_PASSWORD=
```

Defines the application password when password-based authentication is enabled.

Secret:

```text
Yes
```

Must never:

- be committed;
- be sent to the browser except as user-entered login input;
- be logged;
- appear in errors.

Required when:

```env
SETRAI_AUTH_ENABLED=true
```

if password authentication is the selected implementation.

Restart required:

```text
Yes
```

---

# 7. AI configuration

AI is an optional Setrai capability and is off by default. Setrai talks to any
OpenAI-compatible provider: a hosted one or a local Ollama
(`http://ollama:11434/v1`). The same settings as Platai's, so one provider key
can serve both apps. Core training never needs AI.

| Variable | Default | Secret | Purpose |
|---|---|---|---|
| `AI_ENABLED` | `false` | No | Turns the AI features on |
| `AI_BASE_URL` | empty | No | The provider's OpenAI-compatible base URL, e.g. `https://api.x.ai/v1` |
| `AI_API_KEY` | empty | Yes | Sent as a Bearer token; empty for a local provider without a key |
| `AI_TEXT_MODEL` | empty | No | Chat model for the coach. A reasoning model (one that thinks before answering) gives much better reviews and drafts; answers then take about 30 seconds |
| `AI_IMAGE_MODEL` | empty | No | Image model for exercise pictures; empty turns pictures off |
| `AI_TIMEOUT_SECONDS` | `300` | No | How long one call to the provider may take before it fails with "The AI service did not answer in time". Raise it for a slow local model |
| `AI_REASONING_EFFORT` | empty | No | `low`, `medium` or `high`: how long a reasoning model thinks before a coach answer. Lower is faster with less depth. Empty uses the provider's default; not every model accepts it (xAI's grok-4.7 does), and one that does not answers with an error |

All of them need a restart.

The text model is called through `POST /chat/completions` with a JSON answer.
Pictures use `POST /images/generations`, or `POST /images/edits` with a
reference picture sent as a JSON data URL (not multipart) and
`aspect_ratio: "4:3"`. This is the form xAI's `grok-imagine-image` takes; a
provider that only accepts multipart edits cannot make exercise pictures.

The key never leaves the server: it is not logged, not returned to the browser
and is removed from provider error messages.

Settings from earlier versions, `AI_PROVIDER`, `AI_MODEL` and `OLLAMA_URL`, are
ignored and can be deleted.

---

# 8. AI capability behavior

`GET /api/capabilities` returns:

```json
{ "ai": true, "aiImage": true }
```

- `ai` is true when `AI_ENABLED=true` and both `AI_BASE_URL` and
  `AI_TEXT_MODEL` are set;
- `aiImage` is true when `ai` is and `AI_IMAGE_MODEL` is set.

These say the provider is configured, not that it is reachable. A failed call
gives a clear error (`503` when not configured, `502` or `504` when the provider
fails) and changes nothing.

---

# 13. Seed format

The final implementation should document exactly which seed representation is supported.

Possible formats include:


Do not silently support multiple formats without validation.

Once the wallet implementation is selected, this section must be updated with the exact supported format.

---

# 18. Capability endpoint

The browser should consume safe capability state from the server.

Recommended endpoint:

```text
GET /api/capabilities
```

Example response:

```json
{
  "ai": true
}
```

The endpoint must not expose:


---

# 19. Capability versus readiness

There are two useful concepts:

```text
configured
ready
```

A feature may be enabled in `.env` but unavailable because an external dependency failed.

Example:

```env
AI_ENABLED=true
```

but the provider is offline.

The implementation may therefore eventually expose states such as:

```json
{
  "ai": {
    "enabled": true,
    "ready": false
  }
}
```

The initial implementation may use booleans if sufficient.

Do not expose secret diagnostic information through this endpoint.

---

# 20. Profile and user settings

User preferences that change during normal application use should normally live in SQLite, not `.env`.

Examples:

```text
display name
avatar
weight unit
available equipment
training goal
UI preferences
```

These are product settings, not deployment settings.

---

# 21. What belongs in `.env`

Use `.env` for configuration that affects deployment or privileged integrations.

Examples:


---

# 22. What does not belong in `.env`

Do not use `.env` for ordinary user-managed application state such as:

```text
favorite exercises
current program
body weight
exercise history
preferred workout
session state
recovery values
```

Those belong in the application database.

---

# 23. Restart requirements

Most `.env` changes require a Setrai restart.

This includes:


This is intentional.

Setrai does not need to implement live configuration mutation for these settings.

---

# 24. Docker configuration

The expected self-hosted deployment model is Docker Compose with a **published
image**, installed into an empty directory (README paste or `deploy/` templates).
A git checkout is for development (`npm start`), not for production Compose.

The distributed installer templates are `deploy/compose.yaml` (image-only
`dockersette/setrai`) and `deploy/.env.example`. The optional
`deploy/compose.build.yaml` override builds a local image from a source checkout.
See [deployment instructions](deployment.md) for installation and publication.

The container uses a named volume at `/data`, runs as UID/GID 1000, and listens on
internal port 3000. Compose overrides the server's host, port, data-directory,
and database-path environment variables to match this layout. `SETRAI_IMAGE`
chooses a published version or digest, `SETRAI_HTTP_PORT` chooses the host port,
and `SETRAI_BIND_ADDRESS` defaults to `127.0.0.1`. The source-build workflow keeps
using its existing host `.env` and database independently.

The key design goals are:

- persistent data outside the container image;
- secrets supplied at deployment time;
- reproducible startup;
- minimal privileges.

---

# 25. `.env` bind mount versus `env_file`

Setrai may load configuration using either:

```text
env_file:
```

or a mounted `.env` file depending on implementation.

If Setrai ever writes configuration itself, a bind-mounted `.env` may be required.

The current preferred model is:

> The operator edits `.env` manually and restarts Setrai.

Therefore Setrai does not need to write `.env` from the application UI.

---

# 26. Example Docker deployment

Minimal installation (empty directory — not a git checkout):

```bash
# paste compose.yaml from README, or:
# curl deploy/compose.yaml + deploy/.env.example into the folder
cp .env.example .env   # if you downloaded deploy/.env.example as .env.example
chmod 600 .env
docker compose pull
docker compose up -d --wait
```

The image must first be published to Docker Hub. Preserve an existing `.env`
instead of overwriting it. Optional integrations are disabled in this template.
A public deployment needs authenticated HTTPS proxy access or a VPN; the
`SETRAI_AUTH_ENABLED` flag does not implement HTTP authentication yet. API keys
from Settings authenticate other apps, but the web app itself still has no login.

If Ollama runs as another Compose service, point Setrai at its
OpenAI-compatible endpoint:

```env
AI_BASE_URL=http://ollama:11434/v1
```

---

# 27. Reverse proxy

Reverse-proxy settings should usually be handled by the deployment environment rather than Setrai-specific `.env` variables.

Common options include:

```text
Caddy
Nginx
Traefik
```

Setrai should not require one specific reverse proxy.

---

# 28. Public URL

If Setrai later needs to generate absolute URLs, a configuration variable may be introduced:

```env
SETRAI_PUBLIC_URL=https://setrai.example.com
```

Do not introduce it until required.

Potential uses include:

- callback URLs;
- externally shared links;
- absolute media URLs.

---

# 29. Logging

A future logging configuration may include:

```env
LOG_LEVEL=info
```

Potential values:

```text
error
warn
info
debug
```

If implemented, secret values must remain redacted regardless of log level.

---

# 30. Development configuration

Development-specific values may live in:

```text
.env.development
```

if the tooling requires it.

Real secret-bearing local environment files must remain ignored by Git.

Do not commit:

```text
.env
.env.local
.env.development.local
.env.production
```

if they contain secrets.

---

# 31. `.gitignore`

At minimum, ensure:

```gitignore
.env
.env.*
!.env.example
```

If the project uses environment files that are intentionally committed, explicitly whitelist only those known-safe files.

---

# 32. Configuration validation

Setrai should validate configuration during startup.

Examples:

If:

```env
AI_ENABLED=true
```

the AI features stay unavailable until `AI_BASE_URL` and `AI_TEXT_MODEL` are
set as well.

If:


validate:


---

# 33. Conditional validation

Configuration for disabled integrations is not required. For example:


is valid. AI can likewise remain disabled without a configured provider.

---

# 34. Safe validation errors

Validation errors identify the missing or invalid variable without revealing
a configured seed. Provider keys and authentication passwords follow the same rule.

---

# 35. Configuration object

Application code should receive normalized configuration.

Conceptual example:


Secret-bearing values may be held in more restricted configuration structures where useful.

Do not serialize the entire configuration object to the client.

---

# 36. Secret separation

material such as the wallet seed. Never serialize secrets or the full environment
to the client or logs.

---

# 37. Configuration ownership

Configuration parsing belongs under:

```text
src/server/config/
```

Recommended structure:

```text
src/server/config/
├── env.ts
├── config.ts
├── validation.ts
├── secrets.ts
└── capabilities.ts
```

The exact filenames may evolve.

The principle remains:

> Environment parsing is centralized.

---

# 38. Feature configuration access

A feature receives only the configuration it needs through its public service
constructor. Do not pass the complete environment object to every feature;
keep parsing centralized and secret access narrowly scoped.

---

# 39. Default capability state

The default fresh installation should be simple.

Recommended:


AI may be set to `false` instead if the initial installer cannot guarantee an available provider.

The final `.env.example` should reflect the implementation available at release time.


---

# 40. Minimal configuration

A minimal deployment without optional integrations should look similar to:


This should provide a complete core fitness application.

---

# 41. AI-only configuration

Example:


---

# 43. Full optional-integration configuration

Example:


This configuration enables:


---

# 44. Configuration changes

When adding a new configuration variable:

1. add it to `.env.example`;
2. document it here;
3. add centralized validation;
4. define a default where appropriate;
5. classify whether it is secret;
6. define whether restart is required;
7. update capability behavior if relevant.

Do not introduce undocumented environment variables.

---

# 45. Removing configuration

When removing a configuration variable:

1. remove it from `.env.example`;
2. remove it from this document;
3. remove validation;
4. remove implementation usage;
5. update relevant ADRs if the architectural model changed.

Do not leave stale configuration indefinitely.

---

# 46. Configuration and UI

The application UI should not expose every `.env` field as a setting.

Deployment configuration belongs to the operator.

Examples that should generally remain deployment-level:


User preferences such as units and equipment belong in the application UI.

---

# 47. Configuration and security

Security-sensitive values are governed by:

```text
docs/security.md
```

This document defines what values exist.

`docs/security.md` defines how they must be protected.

If the two documents conflict regarding secret handling, the stricter security requirement applies and the documentation should be corrected.

---

# 48. Initial `.env.example`

The initial `.env.example` should be:


This file should evolve alongside implementation.

Do not add configuration merely because a future feature might need it.

---

# 49. Primary configuration rule

Use this distinction:

```text
Deployment concern
→ .env
```

```text
Normal user preference or training data
→ SQLite
```

And always preserve:

```text
.env
→ server
→ validated configuration
→ feature
```

Never:

```text
.env
→ browser
```
