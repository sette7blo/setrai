# Setrai

A self-hosted strength training app. Plan workouts, train with a live session
that sets your next targets, track progress and muscle recovery, and ask an
optional AI coach about all of it. No account, no cloud: your training lives in
one SQLite database on your own server.

![Setrai on desktop: weekly volume, personal records and muscle distribution](docs/screenshots/desktop.webp)

<sub>Screenshots use demo data.</sub>

## Features

### Today: train what is ready

Readiness comes from the muscles you trained and how long ago. Today suggests a
workout for the time you have, built from your equipment and the muscles that
have recovered; swap or drop any exercise, or start one of your programs.

<p>
  <img src="docs/screenshots/today.webp" width="260" alt="Today: readiness and a suggested workout">
  <img src="docs/screenshots/recovery.webp" width="260" alt="Recovery map by muscle">
</p>

### Live workouts that set your next targets

A full-screen session with the exercise picture, one set at a time, rest timer
and elapsed clock. Each exercise starts from a target worked out from your last
two sessions (double progression with a load step per exercise), and an optional
Easy / Good / Hard rating holds the load when a set was a grind. Straight sets,
supersets and EMOM blocks are all supported, and the screen stays on while you
train.

<p>
  <img src="docs/screenshots/live.webp" width="260" alt="Live workout with the load target from last time">
  <img src="docs/screenshots/exercise-progress.webp" width="260" alt="Exercise progress: estimated 1RM, records and recent sets">
</p>

### Progress you can read

Weekly volume, personal records by estimated 1RM, muscle distribution, a
history calendar with a shareable monthly recap, every exercise's trend, and a
body-weight log with a goal.

<p>
  <img src="docs/screenshots/progress.webp" width="260" alt="Weekly volume and muscle distribution">
  <img src="docs/screenshots/history.webp" width="260" alt="Workout history calendar and monthly recap">
</p>

### Exercise library and programs

56 built-in exercises with pictures, instructions and the muscles they work, plus
your own. Build programs with straight sets, supersets or EMOM sections, filter
by goal, focus, format, level or your equipment, and star the exercises you use most.

<p>
  <img src="docs/screenshots/library.webp" width="260" alt="Exercise library with pictures">
  <img src="docs/screenshots/programs.webp" width="260" alt="Program library">
</p>

### Optional AI coach

Bring any OpenAI-compatible provider, hosted or a local Ollama. The coach reads
your training, recovery and equipment, and only changes what you confirm:

- **Ask a question** about stalls, swaps, technique or your numbers. Asked to
  evaluate your programs, it reviews each one against what it is for and offers
  **Apply fix**, showing the changed program next to the current one before
  anything is saved.
- **Plan around how I feel**: tired, sore, or a body part to protect.
- **Write a program**, adding new exercises with pictures if your library lacks them.
- **Weekly review** of where your training stands.
- **Make picture** draws any exercise in the library's style (with an image model).

<p>
  <img src="docs/screenshots/coach-chat.webp" width="260" alt="Coach reviewing programs with Apply fix buttons">
  <img src="docs/screenshots/coach-draft.webp" width="260" alt="Coach planning a workout around sore legs">
</p>

A reasoning model gives much better coaching. Setup and tuning
(`AI_TEXT_MODEL`, `AI_REASONING_EFFORT`, `AI_TIMEOUT_SECONDS`) are in the
[configuration guide](docs/configuration.md#7-ai-configuration).

### Also

- Mobile first, installable as an app on a phone's home screen; works on desktop too.
- Kilograms or pounds, your equipment, training goal and time zone.
- Full backup and restore from Settings, including exercise pictures.
- API keys for other apps, such as the [Omarchy desktop plugin](https://github.com/sette7blo/setrai-omarchy).

---

## Install, develop, publish

**Three tracks (do not mix them):**

| Track | What you do |
|-------|-------------|
| **Install / self-host** | Empty folder + paste below → published Docker image |
| **Develop** | Git clone → `npm start` (no Docker required) |
| **Ship** | Version tag → CI publishes `dockersette/setrai` |

A git checkout is for development. Production installs do **not** clone this repo.

---

## Install (Docker Compose)

Create an empty directory. Add two files. No Node.js and no git checkout.

**compose.yaml**

```yaml
services:
  setrai:
    image: ${SETRAI_IMAGE:-dockersette/setrai:latest}
    restart: unless-stopped
    init: true
    env_file:
      - .env
    environment:
      SETRAI_HOST: 0.0.0.0
      SETRAI_PORT: "3000"
      SETRAI_DATA_DIR: /data
      SETRAI_DB_PATH: /data/setrai.db
    ports:
      - "${SETRAI_BIND_ADDRESS:-127.0.0.1}:${SETRAI_HTTP_PORT:-3000}:3000"
    volumes:
      - setrai_data:/data
    read_only: true
    tmpfs:
      - /tmp:rw,noexec,nosuid,size=64m
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    stop_grace_period: 30s
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"

volumes:
  setrai_data:
```

**.env**

```bash
# Pin a release instead of latest when you want controlled upgrades, e.g.:
# SETRAI_IMAGE=dockersette/setrai:0.1.0
SETRAI_IMAGE=dockersette/setrai:latest
SETRAI_BIND_ADDRESS=127.0.0.1
SETRAI_HTTP_PORT=3000

# Optional AI coach and exercise pictures (any OpenAI-compatible provider):
AI_ENABLED=false
# AI_BASE_URL=https://api.x.ai/v1
# AI_API_KEY=
# AI_TEXT_MODEL=
# AI_IMAGE_MODEL=
# Reasoning time for the coach: low, medium or high (empty = provider default)
# AI_REASONING_EFFORT=medium
# AI_TIMEOUT_SECONDS=300

# Built-in auth is not implemented yet. Keep this off the public internet
# or put it behind a trusted VPN / authenticated reverse proxy.
SETRAI_AUTH_ENABLED=false
```

Then:

```bash
touch .env && chmod 600 .env   # after filling values
docker compose pull
docker compose up -d --wait
```

Open `http://localhost:3000` (or the host/port you set). Data lives in the
`setrai_data` volume and survives upgrades.

```bash
# upgrade
docker compose pull && docker compose up -d --wait
```

The same templates live under [`deploy/`](deploy/) if you prefer downloading files
instead of pasting. Details: [deployment guide](docs/deployment.md).

---

## Develop from source

```bash
git clone https://github.com/sette7blo/setrai.git
cd setrai
cp .env.example .env   # host paths, e.g. SETRAI_DATA_DIR=./data and your port
npm ci
npm run check
npm start
```

Docker Compose is **not** required for day-to-day development. Configure the host
`.env` for your machine; do not use the install folder’s Compose layout on top of
a live source checkout unless you intentionally want a separate container instance.

Optional: build a local image and smoke-test it — see
[deployment guide](docs/deployment.md#build-the-container-from-source).

---

## Publish

CI (`.github/workflows/docker.yml`) builds and pushes multi-arch images to
**`dockersette/setrai`** on version tags (`v*.*.*`), `main` (`latest`), or manual
dispatch. Maintainers do not publish from a casual `docker compose` in the clone.

---

## Support

Setrai is free and self-hosted. If it is useful to you, donations in Monero (XMR)
are welcome:

```
42iX2Knyef7Wi4rZxcWMw84DY7x1HUk67LKCqiqB1r5eLicJFvGbpCzUSiAqV8rGzbPW6yzmSGE93ZikU3PUkwnvQopggMB
```
