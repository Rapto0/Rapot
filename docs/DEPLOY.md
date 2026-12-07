# Verified commit → Docker Compose

Supported production topology: Compose 2.24+, Python 3.12.8 with runtime dependencies
constrained by `requirements-dev.lock`, Node 20.20.2/npm 10.9.9 and Next.js standalone.
Unused legacy PM2/API launcher files were removed in the 21 September repository cleanup.
Docker Compose is the supported production path; historical cutover evidence remains below.

**13 October history retirement deployed and accepted:** source `8b4e1bab` reached
API/frontend and Compose/current at 14:46:08 UTC. A separate, backup-bound cleanup
committed at 15:01:12 UTC; the same API container returned healthy at 15:01:29 UTC.
Independent acceptance passed at 15:11:48 UTC: all four services healthy, 13 pages,
32 static assets, two redirects, protected records and retired endpoints verified.
Middleware/PostgreSQL identities and all private files stayed unchanged. Cleanup
did not run as a migration or application startup. See the
[history retirement record](INDICATOR_ALARM_TRANSITION_2026-10-12.md), including the
recovered SSH receipt, verified backup and exact deletion scope. Code rollback
does not restore deleted history; any data restore requires separate review.

**Earlier 12 October transition:** the legacy scheduled scanner,
Telegram command bot, automatic scanner AI and Flask health process are removed.
Source `a099dbb` reached API/frontend and Compose/current at 12:05:39 UTC;
independent acceptance passed at 12:15:02 UTC. The old bot container is absent,
all four persistent services are healthy, and middleware/PostgreSQL identities
are unchanged. Only two obsolete bot assignments were removed from `main.env`;
other bytes and private files were preserved. See the
[migration record](SERVER_ONLY_MIGRATION_2026-10-12.md) for exact evidence and limits.

Use normal clean backend/frontend builds for this transition. `Dockerfile`, runtime
entry points and dependency inputs changed. The historical API-delta and Borsapy
additive/source-only paths below require unchanged base inputs and are not suitable
for this release; do not bypass their hash guards. The old frontend derivative also
requires exact base/config equivalence, which is not a substitute for a reviewed
normal image after the health-proxy/build-input change.

## Services

| Service | Host endpoint | Storage/start condition |
|---|---|---|
| main-init | none | Main SQLite schema preparation via existing `db_session.init_db` policy |
| api | 127.0.0.1:8000 | main-init success; one worker; server alarms and market-data workers |
| frontend | 127.0.0.1:3000 | API health; standalone output |
| postgres | internal only | Optional middleware profile; dedicated named volume |
| middleware-migrate | none | PostgreSQL health; Alembic upgrade |
| middleware | 127.0.0.1:8001 | Migration success and current revision check |

With the middleware profile enabled, API, frontend, middleware and PostgreSQL are
the four persistent services. `main-init` and `middleware-migrate` are one-shot jobs.
There is no `bot` service or port 5000 listener in the current Compose source.

API and main-init share the **directory** `RAPOT_DATA_DIR` (default `./runtime-data`),
including `trading_bot.db`, caches, encrypted provider credentials and SQLite WAL/SHM
files. Code comes from images, without a source bind mount. The API's two alarm
engines retain their separate database-adjacent process locks; do not delete live
lock files. The earlier bot removal preserved all stored data. The subsequent,
explicitly requested legacy-history cleanup uses a separate reviewed maintenance
transaction; deployment itself must not silently delete records. See the
[history retirement contract](INDICATOR_ALARM_TRANSITION_2026-10-12.md).

Middleware never mounts the main SQLite directory. Its optional profile pins DRY_RUN,
trading disabled and live adapter disabled. Deployment does not enable or send broker orders.

## First cutover from the old layout

The deployment target is `root@138.68.71.27`, with releases under `/opt/rapot/releases`
and `/opt/rapot/current` selecting the active release. The original `/root/Rapot` checkout
was retained at the initial cutover; later scoped cleanup is recorded separately.
P1-2 cutover and HTTPS were verified after SSH access was restored;
see [the current release and evidence record](RAPOT_DEVAM_PLANI.md). Keep private
keys and passwords outside reports. The following checklist describes the initial cutover.

1. Record server commit, checkout changes, PM2/systemd/nohup processes, listening ports,
   actual data paths and reverse proxy. Do not stop unidentified processes.
2. Back up SQLite with its backup API, or stop identified writers before copying the database
   and WAL state. Back up any middleware database separately.
3. Prepare an absolute `RAPOT_DATA_DIR` with the reviewed DB/cache. Compose never moves
   root-level databases or selects among old copies. The release helper requires an existing
   main DB; `RAPOT_ALLOW_EMPTY_DATA=1` is only for a deliberately new empty installation.
4. Stop identified legacy Rapot writers during cutover. Old code predating the new file lock
   is not protected by it. Keep secrets in `.env` or `RAPOT_MAIN_ENV_FILE`, outside Git/images.
5. Expose the frontend through the reviewed HTTPS reverse proxy, including WebSocket Upgrade
   headers. Backend ports bind to loopback. A public webhook route must not expose middleware
   management paths. Verify P0-2 login/admin configuration before publishing.

Host Nginx upstreams must explicitly use `127.0.0.1` for ports 3000, 8000 and 8001,
matching the Compose bindings. `localhost` can resolve to `::1`, where these services do
not listen, causing intermittent 502 responses even when containers are healthy. Preserve
each location's existing path/trailing-slash and WebSocket behavior when changing the host.
Back up the active configuration, run `nginx -t`, reload Nginx, then verify public HTTPS
routes. On this VPS, the reviewed configuration is `/etc/nginx/sites-available/default`.

Frontend image builds use `API_PROXY_TARGET=http://api:8000`; changing this target
requires a rebuild. Browser HTTP/WebSockets use `/api`; health uses `/api/health`
and authenticated `/api/advanced-alarms/status`. Local npm builds default to
`http://localhost:8000`, which is not the API address inside the frontend container.
The removed `/health-api` location must not keep proxying to the stopped port 5000
service. Any host Nginx change needs its own exact configuration diff, backup,
`nginx -t` and HTTPS verification; rebuilding Next.js alone does not update host Nginx.

## Release

Outside the 12 October architecture transition, for a frontend-only change with
unchanged runtime files, the optional
`publish_frontend_source` workflow input publishes a smaller source image.
The ordinary image is built first at the exact source commit. The source image
derives from the pinned accepted frontend and replaces only `/app/.next`,
`/app/public`, `/app/server.js`, and `/app/package.json` inside the build;
these replacements do not delete production host files. Its complete merged
filesystem (content, type, ownership, permissions, links) and image configuration
must match the ordinary image. Files outside those paths must also match the
accepted base, and the entire base layer prefix must remain present. Archive
ordering and modification times are excluded from this comparison. Both images
must serve pages and assets with network access disabled before the source image
is published. Publication preserves `frontend-source-proof-<sha>` evidence.
This path does not relax exact-source CI, live capacity, reserve, protected-service,
or production acceptance checks; it neither deploys nor cleans up the server.

Complete tests, lint/types, builds and required CI for the exact commit. P1-7 and P1-2
initial-release checks are recorded as complete in the plan. `scripts/deploy.ps1` checks
clean tree/branch/full SHA, optionally pushes, then prints server commands. It does not stage, commit, stash, reset
or connect over SSH. Supplying a SHA does not run or replace the release checks.

```powershell
$releaseCommit = git rev-parse HEAD
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1 -VerifiedCommit $releaseCommit
# Optional, only after release checks:
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1 -VerifiedCommit $releaseCommit -Push -IncludeMiddleware
```

The generated preflight is read-only. The deployment block rejects dirty checkouts, changed
remote SHAs, incompatible branches, legacy supervisors and unknown port owners. It updates
by fast-forward only, builds and starts services with health waits, then checks SHA/health.
A push or printed command list is not a successful server deployment.

After the cutover/data checks and exact server checkout:

```bash
export RAPOT_DATA_DIR=/absolute/reviewed/rapot-data
export RAPOT_RELEASE="$(git rev-parse HEAD)"
docker compose config --quiet
docker compose build api frontend
docker compose up -d --wait --wait-timeout 180 api frontend
docker compose ps --all
docker compose logs --tail 100 api frontend
curl --fail http://127.0.0.1:8000/health
curl --fail --output /dev/null http://127.0.0.1:3000/
```

Also verify authenticated UI and WebSockets through the real reverse proxy. Record full
server SHA, image IDs and services. Local health alone does not prove TLS/login/webhook routing.
API health is separate from proving that alarm evaluation and its market input are
ready. Read authenticated `/advanced-alarms/status` and `/alarms` runtime metadata,
including freshness/backlog/errors; do not create test rules or send Telegram as
an implicit health check. The manual AI workflow has its own acceptance.

For this transition, the deployment plan must remove the obsolete `bot` service
and its image override without changing the protected middleware/PostgreSQL runtime,
private environment/credential bytes or user data. Do not restart the stopped bot
as an automatic rollback step. Keep its image and historical evidence until a
separate cleanup decision. Use exact-source CI and published digests, a fresh
offhost SQLite backup with independent integrity/schema/typed-fingerprint restore
verification, measured image-layer costs and the fixed 528 MiB disk reserve.
The main schema is unchanged by retiring the bot; no data deletion or restoration
is part of the rollout. Verify stored records and opt-in alarm configuration after
the API/frontend switch; publication or stopping the bot is not deployment acceptance.

### Historical API source update with an unchanged runtime

This path describes earlier releases. Its unchanged-input guards reject the
12 October bot-removal runtime; the normal backend build is required for that change.

`Dockerfile.api-delta` can reuse the immutable `279aa9f` production backend
runtime when Python/dependency build inputs have not changed. The optional
`publish_api_delta` manual workflow input verifies those inputs, replaces `/app`
inside the build image with the exact Git source, compares installed distributions,
and checks source hashes, imports, temporary SQLite CRUD and four alarm indicators
without network. Only after these checks does it publish
`backend:api-<full-source-sha>` in the existing backend package. The ordinary
backend/frontend publication remains available. The API image records its source
and base digest separately; this path does not update inherited dependencies.

This avoids downloading a rebuilt Python dependency layer on the constrained VPS.
It does not waive exact-source CI, measured registry layer costs, the fixed 528 MiB
reserve, an independently restored and verified offhost SQLite backup, or rollback
preparation. An alarm release may replace API and frontend only, preserving bot,
middleware and PostgreSQL containers. Record their individual image/source
identities; `current` is not the source revision of every running component.

The 2 October 2026 server-alarm release used this path for API and frontend
source `d4d2b6588744dc82779ef240ef292241933a20ff`. CI `37004866806` and both
publication jobs in `37005938969` passed. API digest is
`sha256:fb6bff3d29d6e8f8d088a0c23857e1eee8790742288616373249d2f8cc21026e`;
frontend digest is
`sha256:d0403873d7fd836709f515efa5e4f3629cb6f4fee65d03c1a41f1d6b8c7e0a8f`.
Bot, middleware, Compose and `current` retain `279aa9f`; their existing backend
digest remains the API dependency base. Only the API's explicit image and the
frontend image changed in the private Compose override.

The verified offhost backup restored all seven original tables with matching
schema and typed row fingerprints before rollout. Startup added three empty
alarm tables; a separate read-only check confirmed the original schema remained
unchanged. Authenticated runtime GETs, public provider computations, four HTTPS
pages, 17 static assets and anonymous 401 responses passed. No live alarm,
Telegram test notification, middleware order, database restore or cleanup was
performed. `/root/rapot-ops/20261002-server-alarms/deployment.json` records the
health/SSR/auth boundary; separate acceptance covers the runtime and schema.
The final recorded free space was 1,056,694,272 bytes, above the fixed 528 MiB
reserve. Exact evidence hashes and acceptance boundaries are in the
[continuation plan](RAPOT_DEVAM_PLANI.md#son-üretim-ve-yayın-kanıtları).

### Historical Borsapy runtime extension

The 7 December 2026 removal deletes these build inputs and the publication job.
This section records the former workflow and its verification. Use the ordinary
clean API and frontend build for the removal release.

The following recipe and dated evidence belong to the former runtime. They do not
authorize retaining removed dependencies or bypassing changed `Dockerfile` guards.
The current four-service transition uses a newly built standard backend image.

`Dockerfile.borsapy-runtime` is a separate additive dependency path. It reuses the
same immutable `279aa9f` backend image and installs the complete production
requirements against the reviewed lock. It does not relax `api-delta`'s unchanged
dependency guard. The optional `publish_borsapy_runtime` job requires all 98 base
distributions and their installed-file hashes to remain unchanged, with exactly
22 reviewed additions. `scripts/verify_borsapy_runtime.py` also checks the full
lock, security constraints, `pip check` and the complete shared layer prefix.

For source updates, the same job first compares `requirements.txt`,
`requirements-security.txt`, `requirements-dev.lock`, `.python-version` and
`Dockerfile.borsapy-runtime` against accepted source
`ab18dc48881964f6211dc9d9a63ebe33cec9c785`. If all five are unchanged,
`Dockerfile.borsapy-source` derives from the accepted image
`ghcr.io/rapto0/rapot/backend@sha256:384674f3a7230ae4a6b182ac26e6114808627555988cb3305e7ed906b7d59def`.
It only replaces `/app`; no packages are installed. A changed input selects the
existing additive recipe and its existing guards; a failed Git comparison blocks
publication. Both Dockerfiles are included in the source-hash manifest.

The source derivative retains `io.rapot.runtime.extension=borsapy-0.11.0-v1`,
sets `io.rapot.runtime.mode=source-only`, and labels its actual direct base as
`384674f3…`, rather than the older ancestors. `build-mode.json` records the decision.
The 98-base-plus-22-additions proof against `9be0fdb6…` remains mandatory in both
modes. Source-only mode additionally records `source-only-verification.json`:
all 120 distribution versions and installed-file inventories must exactly match
`384674f3…`, with its complete ordered layer prefix and matching base labels.
Inventories hash distribution-manifest files, excluding generated bytecode;
they do not claim to audit unrelated operating-system files. The source-only
Dockerfile has no package or operating-system mutation instructions.

Before publication, the Linux image must pass source hashes, native imports,
encrypted-store roundtrip, temporary SQLite initialization and synthetic
research/native-indicator checks with networking disabled. Evidence is saved as
`borsapy-runtime-evidence-<source-sha>`; the resulting tag is
`backend:borsapy-<source-sha>`. Local verifier tests do not prove that a Linux
image has passed these gates.

Registry compressed-layer sizes, added unpacked sizes, fresh server capacity,
the fixed 528 MiB reserve, a verified offhost database backup and rollback images
remain mandatory deployment gates. No image pruning is implied. The first
research release updated API/frontend while preserving the old bot. The later
4 October site-wide Borsapy transition moved API, bot and frontend together: API
and bot shared the verified source-only backend digest, with explicit
`BORSAPY_USE_FOR_BIST=true` overrides. That historical transition preserved
middleware, PostgreSQL, the older backend anchor, initializer/migration services
and private env files, with an eleven-table backup. It does not prescribe the
current topology: the 12 October clean release removed the bot, preserved all
15 SQLite tables, and removed exactly two obsolete bot lines from `main.env`.
The subsequent 13 October release retired legacy history while preserving the
schema and alarm records. Use the current
[history retirement record](INDICATOR_ALARM_TRANSITION_2026-10-12.md).

The 4 October 2026 release deployed API/frontend source `4b15335` using this
extension. Exact-source CI `37159767810` and publication `37159767909` passed.
The user specifically approved removal of two unused frontend digests; only
those references were removed, without prune/force. Capacity was measured again,
and a fresh offhost SQLite snapshot was independently restored and verified.
Only the two explicit image fields changed; bot/middleware/PostgreSQL, private
environment files, Nginx, Compose source and `current` remained unchanged.

`/root/rapot-ops/20261004-borsapy/deployment.json` records successful
health/SSR/auth-boundary acceptance at 06:21:23 UTC. Separate read-only acceptance
confirmed borsapy 0.11.0, 51 operations/9 groups, three authenticated local GETs,
three HTTPS pages, 17 static assets and anonymous 401/no-store responses.
All ten existing table schemas were preserved and the research workspace table,
columns and index were verified. Connections were unconfigured; no provider,
account, alarm or order test was performed. All five containers were healthy
with zero restarts; final free space was 839,430,144 bytes, above the fixed
528 MiB reserve. Exact digests, evidence hashes and remaining live acceptance
are in the [continuation plan](RAPOT_DEVAM_PLANI.md#son-üretim-ve-yayın-kanıtları).

### Site-wide Borsapy source-only rollout — 4 October 2026

Source `ab18dc48881964f6211dc9d9a63ebe33cec9c785` passed all five jobs in
[CI 37187054987](https://github.com/Rapto0/Rapot/actions/runs/37187054987) and both
requested jobs in [publication 37187060992](https://github.com/Rapto0/Rapot/actions/runs/37187060992);
the unrequested API-delta job was skipped. CI passed 1,385 Python tests with one
optional skip/three warnings and 250 frontend tests. The publication evidence
verified 266 source files, all 120 unchanged distribution file inventories and
the complete `b9695f5f…` layer prefix.

At 08:02:14 UTC, API and bot moved to
`ghcr.io/rapto0/rapot/backend@sha256:384674f3a7230ae4a6b182ac26e6114808627555988cb3305e7ed906b7d59def`,
with explicit `BORSAPY_USE_FOR_BIST=true`. Frontend moved to
`ghcr.io/rapto0/rapot/frontend@sha256:bbb7bb3821811618641127ead98d08130804c88aec8bd11591692ba90ca3e7ba`.
Runtime checks verified 120 packages and 28 canonical source files. Middleware
and PostgreSQL container identities/start times/restarts, DRY_RUN settings,
private environment files, Nginx and the `279aa9f` Compose/current source remained
unchanged. No initializer, migration, production restore, cleanup or plan upgrade
was performed; rollback was not needed.

The 07:48:21 UTC offhost snapshot produced a 150,096,490-byte gzip archive;
all eleven tables passed independent restore verification. Added image capacity
was 117,284,294 bytes; the required 740,138,438 bytes included the fixed 528 MiB
reserve, 64 MiB runtime allowance and 2 MiB evidence allowance. Final free space
was 804,610,048 bytes.

Separate read-only acceptance passed at 08:02:47 UTC: 45 anonymous private GETs
across loopback/HTTPS returned 401/no-store; Flask checks verified protected paths
and sanitized anonymous status. WebSockets rejected anonymous access with 4401
and acknowledged authenticated signal access. Five SSR pages, 22 JS/CSS assets
and all eleven unchanged table schemas passed. TradingView/EVDS/X connections
remained unconfigured; no live account, price/candle, corporate-action or provider
test was performed. Normal startup traffic was not measured. Ignored evidence
is retained in `runtime-data/borsapy-market-deploy/`; exact backup and deployment
records are summarized in the [continuation plan](RAPOT_DEVAM_PLANI.md#son-üretim-ve-yayın-kanıtları).

### Historical frontend-only release procedure

The historical P2-1 archive procedure below applies to changes confined to frontend
application code and release documentation: its exact source diff requires backend code,
Compose, lock files and build inputs to remain unchanged. The separately reviewed P1-G2
dependency rollout below has its own source manifest and acceptance gates.
The P2-1 operator uses a source archive under `/opt/rapot/releases/<sha>` and the existing
private `/etc/rapot` environment files plus `compose.images.yml` digest overrides. It pulls
only the verified frontend digest, then runs Compose with the explicit project/environment/
override files and `up -d --no-deps --no-build --pull never frontend`. It does not run
initializers, migrations or restart API, bot, middleware or PostgreSQL.

The `current` source symlink and frontend OCI revision can advance while backend images and
`release.env`'s `RAPOT_RELEASE` remain at the previous backend SHA. Record
`release_source_sha`, `frontend_source_sha`, `backend_source_sha` and both image digests
separately; a single current symlink is not evidence that every service runs that revision.
Before and after the rollout, compare protected container IDs, image IDs, start times,
restart counts, environment file bytes and Nginx configuration. Preserve the prior frontend
digest/source and private config backup for frontend-only rollback. Do not restore databases
for a frontend failure. Local mocked interaction tests, external HTTPS/SSR checks and the
unchanged backend health checks are separate acceptance evidence.

## P2-3 rollout evidence — 11 September 2026

Application source `bacbfab814bb659f093a33733934b56f2bf5b19a` passed
[CI 34636602751](https://github.com/Rapto0/Rapot/actions/runs/34636602751) and
[image publication 34637100266](https://github.com/Rapto0/Rapot/actions/runs/34637100266).
The full API/bot/frontend/middleware rollout was verified at **19:14:51 UTC**.
All four application services now use that source; PostgreSQL was not recreated.

| Image | Immutable registry digest |
|---|---|
| Backend | `sha256:18dcf104fd3e3e85d6d016c22d76a98e6dbf88ae4e0a9b60554803468d0c81b4` |
| Frontend | `sha256:369674a790d86d84ee06e16edc050e2968d5928f511a31f666d5644ecfb65340` |

Evidence is retained in `/root/rapot-ops/20260911-p23/`: source preparation,
`deployment.json`, private configuration backups, and the independently verified
`trading_bot.before.sql.gz`. The SQL gzip is **135,495,129 bytes** with SHA256
`1ccfea7dbd37e632193e91d697a0fa80318fa251ad7d4e82149877376685d45c`.
A fresh read-only SQLite transaction bound the schema, metadata, typed row fingerprints
and SQL stream to one snapshot. Its independent private local restore passed integrity
and logical comparison for all **7 tables**; the restored file is **1,019,465,728 bytes**.
The physical size/hash differs from the source database and is not the comparison contract.
The additional PostgreSQL dump is **59,240 bytes** and its archive catalog was checked;
no independent PostgreSQL restore was performed in this rollout.

The first operator attempt rejected only the nonexecuted `x-python.image` template tag
comparison, before any pull or service change. Its three preparation records remain in
`attempt-1/`; the narrowly corrected operator completed the second attempt. Source
Compose, `db_session.py` and the entire Alembic chain were unchanged. No manual
initializer, migration, backfill or database restore was executed.

API startup preserved the six main application table counts; they also matched after
bot startup. PostgreSQL container ID/start time and counts **135/135/28/383** were unchanged.
All five services were healthy with restart count zero. HTTPS `/api/health` returned 200
in **0.036 s**; `/`, `/signals`, `/alarms`, `/chart` returned HTML/200. The shared signal
feed was ready, Binance/BIST providers reported started, and the scheduler reached its
local `running` lifecycle after **43.781 s** of observation. This does not establish a
completed fresh market scan, interactive browser acceptance, or a load benchmark.
An independent HTTPS check from the local Windows host at **19:19:35 UTC** returned
healthy/200 for API (**0.204 s**) and bot (**0.187 s**); these are separate observations.

Credentials, Nginx and DRY_RUN/trading=false/live=false were preserved. No testnet/live
orders or external AI/Telegram tests were sent. Old source trees, images and backups
remain; free disk after acceptance was **884,736,000 bytes**. Recheck capacity before
the next rollout. P1-G1 dependency-advisory triage and P2-4 concurrent-load latency remain
open; security findings are report-only, with full reports retained.
The nine exact-CI report/manifest/log files were copied and hash-verified under
`security-reports/`, so advisory triage does not depend on GitHub's 14-day artifact retention.

The final plan/deploy documentation commit is recorded separately in
`documentation-release-record.json`, with canonical Git blob hashes under `documents-final/`.
That documentation publication requires its own successful exact-SHA CI and does not
change the running application source, images, database or service lifecycle.

## P1-G1 rollout evidence — 11 September 2026

The dependency-security release **ccd61544ede603eb064d871a4ec797c5057307f4** was
verified in production at **20:56:32 UTC**, replacing `bacbfab8` for API, bot,
middleware and frontend. [CI 34641121926](https://github.com/Rapto0/Rapot/actions/runs/34641121926)
and [image publication 34641767731](https://github.com/Rapto0/Rapot/actions/runs/34641767731)
passed. The application source, configuration and acceptance record are retained in
`/root/rapot-ops/20260911-p1g1/`; `deployment.json` has status `verified` and SHA256
`f3d9444edf4484b4f42e81508b9425823f24b4af599af42218629e21f3a15fc2`.

| Component | Immutable image reference |
|---|---|
| Backend | `ghcr.io/rapto0/rapot/backend@sha256:0a92fc448e73134d82450c277219d2db82776ec6c9d4aa36c5a6ed5b7665ee39` |
| Frontend | `ghcr.io/rapto0/rapot/frontend@sha256:80145f4222058ef16e3dcc73a1f7dd002d07593d42db3c94dc57a73e76a5bda4` |

Local and Linux CI ran **710 Python tests without warnings**; the exact **115-package**
security inventory had zero known pip-audit advisories at the recorded scan. Bandit
still had 15 MEDIUM and 1,534 LOW findings; security remains report-only. This is not
an assertion that the operating-system image or application has no vulnerabilities.
The patch replaced python-jose with PyJWT HS256/required expiry, removed the unused
Streamlit branch and applied reviewed compatible dependency fixes. Schema, Compose
topology and the Alembic chain were unchanged; no manual initializer, migration,
backfill or production database restore was run.

The user rejected a paid server upgrade. After durable private copies and repeated
SHA/CRC/SQLite/ACL verification, the user's direct continuation authorized only the
three named historical gzip server copies listed in the
[continuation archive](archive/RAPOT_DEVAM_GECMISI_2026-09-21.md#p1-g1--python-bağımlılık-güvenliği).
Their removal is audited in
`/root/rapot-ops/p1g1-cold-retirement-5e4659d7a3e64888ae7405e9062680a0/`.
Observed free space increased by **606,547,968 bytes**. The six local files under
`C:\Users\memet\RapotBackups\20260911-p1g1-cold`, P2-3/P1-6 server backups and all
rollback images/releases were retained. This is no general cleanup authorization.

A new fixed-read-transaction SQL gzip snapshot was independently restored locally:
archive **135,547,494 bytes**, SHA256
`0d3036738f5acc171eca64a996849e709afd1312c0ab80543426d06a361a5e5c`.
Integrity, schema/pragmas and typed row fingerprints matched for all seven tables,
including legacy `lost_and_found`; the restored file is **1,019,871,232 bytes**.
The extra PostgreSQL custom dump is **59,240 bytes**, SHA256
`599993412c9b28dd21a2a14ab81eb27106569fad0459d374842e778e01c5fa71`;
its 66-line catalog was checked, but no independent PostgreSQL restore was performed.

Verified OCI blob/diffID measurements budgeted the remaining image cost plus
400 MiB reserve and 128 MiB growth allowance before each pull. Backend first shared
six layers; frontend shared all 13 layers. Every capacity gate passed; no old image
was pruned. Free space after acceptance was **724,676,608 bytes (~691 MiB)**.
These are checkpoint measurements, not a continuously measured peak. The next rollout
must recalculate available capacity; a paid upgrade remains unauthorized.

All five containers were healthy with zero restarts. Main counts before/after were
signals **1,733,137**, scan_history **6**, ai_analyses **26,393**, bot_stats **4** and
trades/orders **0/0**. PostgreSQL identity/start time and **135/135/28/383** counts
were unchanged. HTTPS health returned 200 in 0.047 s; `/`, `/signals`, `/alarms`
and `/chart` returned HTML/200. SignalFeed/providers were ready, and the scheduler
reached `running` after **47.298 s**. Separate Windows HTTPS API and bot probes each
returned healthy/200 in 0.203 s. No new full-scan, interactive-browser or load
acceptance is implied.

The rollback-protected auth acceptance passed **13/13 cases**: readiness, anonymous
and invalid-bearer 401 boundaries, unauthorized empty webhook 401 boundaries, and
existing admin/user login and identity. Admin `logs?limit=0` reached 422 validation;
the normal user received 403. Credentials/tokens stayed in RAM and were excluded
from result logs; no account was created. Old jose-token compatibility remains a
local/Linux test result, not a separately exercised live-session claim.
Credentials/Nginx, DRY_RUN/trading=false/live=false and disabled AI were preserved.
No testnet/live order or external AI/Telegram test was sent. P1-G1 is complete;
P2-4 latency and the deferred TradingView/alarm/order acceptance remain open.

The nine exact-code-CI report/provenance files were hash-verified under `security-reports/`;
`security-publication.json` retains source/artifact identity independently of GitHub artifact
retention. No runtime database or environment file was included.

The final documentation commit/CI and canonical Git blob checksums are recorded
separately in `documentation-release-record.json` and `documents-final/` under the
same OPS directory. Publishing these two documents does not restart the application
or alter images, configuration or databases.

## P2-4 production follow-up: tag query index

The first `aadde728f7e83a636b9493b660fed33434564e9a` rollout passed service,
HTTPS/SSR, data preservation and 13 auth checks on 13 September. Concurrent reads
still timed out on the BELES/COK_UCUZ lists; this rollout did not close P2-4.
The old plan used the single-column tag index followed by a temporary date sort.
The follow-up adds only the partial `(special_tag, created_at)` index for non-NULL
tags. Total signal counts remain exact: NULL and non-NULL partitions are counted
in the same SQL statement using covering tag indexes. No response cache or
restricted history window is introduced. Equal timestamps retain the existing
unspecified tie order; an index change can alter which tied rows enter a LIMIT.

This is an additive main SQLite index change, not a middleware Alembic revision.
Verify the exact new/old source and index definition, take a fresh independently
restored SQLite backup and a separate PostgreSQL dump, and include index creation
in the disk/WAL budget. Stop the main writers before the reviewed startup step.
Compare schema objects before/after: only `idx_signals_special_tag_created` may be
added; table contents, columns and PostgreSQL identity must be preserved. A code
rollback retains this compatible index and never restores or downgrades live data.
The prior operator's blanket no-schema-change check must not be disabled generally.

With limited VPS space, the reviewed fixed SQLite read transaction may stream its
SQL gzip directly to the operator's private computer instead of retaining another
large VPS archive. Both ends must verify the complete compressed hash/byte count;
the source SQL hash, snapshot schema/pragma and typed row fingerprints must match
an independent full restore. Retain the source manifest, private archive and restore
proof, bind their hashes to the exact rollout, and verify the private copy again
before cutover. A truncated stream or missing offhost proof blocks deployment.
Keep time, compressed-size, WAL-growth and disk-reserve guards active even under
network backpressure. The PostgreSQL dump remains separate; catalogue validation
and offhost copy hashes do not claim an independent PostgreSQL restore.

Production acceptance keeps its preselected bounds: three signals WSS connections,
three waves of eight representative REST reads, REST p95 below 5 s, WSS opening
below 3 s, protocol ping/pong p95 below 1 s and application heartbeat below 35 s.
These small-sample smoke checks are distinct from the isolated 250/500 ms benchmark
and are not a production SLA. Record all failures, application heartbeat/REST
overlap and socket cleanup; do not raise thresholds to conceal a failed run.
The current final deployment result is recorded in the continuation plan and the
versioned operator evidence, rather than inferred from published images.

### Verified index rollout — 13 September 2026

Source `279aa9fea99b520e661b43f104a2bf4791893ac3` passed
[CI 34745255161](https://github.com/Rapto0/Rapot/actions/runs/34745255161) and
[image publication 34745419330](https://github.com/Rapto0/Rapot/actions/runs/34745419330).
The deployment was verified at **07:44:25 UTC**, followed by successful bounded
concurrent-read acceptance at **07:45:19 UTC**. Evidence belongs to
`/root/rapot-ops/20260913-p24-index/`; local result copies are
`runtime-data/p24-index-deployment.json` and
`runtime-data/p24-index-production-read-acceptance.json`.
Backend digest is `sha256:9be0fdb6097f52bf97730f44c86d28c24e2c0cea1fe181e7e8fd668177fdb034`;
frontend digest is `sha256:e1e3702c591dd7f94793d93e0f1015310013a3233a0430087084db9d79327972`.

The fresh **07:24:47 UTC** SQLite snapshot streamed directly to private offhost
storage: **136,013,613 bytes**, SHA256
`2e7eb8f3b6765be5451333a3c4e494551661cb2964184065d221ed9f0eb299d6`.
Independent full restore and comparison passed in **69.66 s**; no SQLite archive
was retained on the VPS. The source archive was size/hash/CRC checked in bounded
RAM before extraction. Every capacity gate retained the 400 MiB reserve,
128 MiB growth margin and, until schema verification, a 16 MiB index-build allowance.
Final deployment free space was **580,993,024 bytes**. These are checkpoint
observations; neither a continuous disk peak nor future rollout capacity is implied.

Only `idx_signals_special_tag_created` was added to the main schema. Before/after
counts remained signals **1,740,288**, trades/orders **0/0**, scan_history **13**,
ai_analyses **26,393** and bot_stats **5**. PostgreSQL container identity and
**135/135/28/383** counts were preserved. All five containers were healthy with
zero restarts; HTTPS/SSR, feed/provider readiness, scheduler and **13/13 auth cases**
passed. Credentials/Nginx, disabled AI and DRY_RUN/trading=false/live=false were
preserved. Previous images, source, backups and the compatible rollback path remain.

The unchanged production bounds passed for **24 measured REST reads and three
signals WSS connections**. Nearest-rank p95 values were health **313 ms**,
BELES/COK_UCUZ **594/469 ms**, stats **2,438 ms**, WSS opening **516 ms**, and
protocol ping/pong **63 ms** across 162 samples. All three application heartbeats
arrived about 30 s after opening; one overlapped a REST read. All three test sockets
closed, signals-channel counts returned **1 → 1**, and runtime source/container/config
identity was unchanged. Initial failures remain separate evidence. These three
samples per REST route close the defined P2-4 smoke acceptance, not a production
SLA, continuous signal-delivery guarantee or full browser/load test. No testnet/live
order, actual TradingView alert delivery or external AI/Telegram test was performed;
those deferred checks and P3 work remain separate.

Record the final documentation commit/CI and canonical blob hashes separately
in this OPS directory's `documentation-release-record.json`. Documentation-only
publication does not rebuild images, restart services or change the database.

## Frontend-only component rollout — P3-1 first step, verified

The first P3-1 COMBO change preserves measured zero and excludes unavailable or
non-finite components from voting. Six new regressions and **105 frontend tests**
passed locally. Source `967f137351290735d7e6ae556b4ad237c253677c` passed
[CI 34746909758](https://github.com/Rapto0/Rapot/actions/runs/34746909758) and
[image publication 34747132287](https://github.com/Rapto0/Rapot/actions/runs/34747132287).
The bounded frontend production rollout passed on 13 September at 08:59:10 UTC.
This completed the first COMBO fix. The remaining P3-1 work was accepted in the
later source and 21 September Pine closure records below.

For this P3-1 first step, the component rollout avoided another full source archive
after the exact Git diff was restricted to reviewed frontend files and documentation,
with build/dependency inputs, backend code, schemas and Compose unchanged. Retain
the current `279aa9fea99b520e661b43f104a2bf4791893ac3` Compose source,
`/opt/rapot/current`, `RAPOT_RELEASE` and all backend image selections. Record the
frontend revision separately in a canonical component manifest: base/new source
SHAs, reviewed paths and Git file hashes, exact successful CI/publication runs,
and the immutable frontend image digest with matching OCI source identity.
Verify these against the deployed base and candidate image before cutover; do not
describe the mixed component revisions as a whole-stack source upgrade.

Measure pending compressed layers, unpacked allocations and metadata against
fresh disk capacity before each pull; retain the **400 MiB reserve + 128 MiB growth
allowance** without weakening either. Keep the previous frontend image and exact
selection for rollback. Replace only the frontend digest in the image override,
verify resolved Compose differs only there, and start only `frontend` with
`up -d --no-deps --no-build --pull never` using the retained Compose source.
This path runs no DB initializer, migration or backup restore and does not restart
API, bot, middleware or PostgreSQL. Their container IDs, images, start times and
restart counts, plus credential/release environment and Nginx hashes, must remain
unchanged. Preserve every existing backup and rollback image; the component
manifest alternative does not authorize pruning or a paid capacity increase.

Accept the exact frontend image through HTTPS/SSR, assets and the relevant
COMBO/worker/local-alarm checks, then verify protected services and configuration
again. On failure, restore only the previous frontend selection and verify it is
healthy. Record source/image identity, checks, capacity and result in versioned
operator evidence. No actual alarm delivery, exchange order or full P3-1 completion
is implied by this frontend acceptance.

The published frontend digest is
`sha256:9b9fd4dda8a62adb568dbce71b5eda8111c2c583d6130de6db07efa280512f3b`.
Its first 11 layers are shared; the remaining two require **19,369,458 B** compressed,
**65,929,216 B** conservative unpacked allocation and **13,140 B** metadata.
With the fixed reserves and 2 MiB evidence budget, free space must exceed
**641,057,094 B**. The predeployment observation was **578,150,400 B**: roughly
60 MiB more was needed at that time. Those measurements and the initial no-pull
state are historical; the approved cleanup and actual rollout follow below.

The one-file predeployment proposal identified an unused, backed-up ARCHIVED system
journal with **75,501,568 B** allocated.
The exact path/hash and private archive verification are in the continuation plan
and `runtime-data/p31-one-journal-removal-proposal.json`, SHA256
`9f88d6e7c18307c3dcd080ecedd9b4f6c38a1c3fb299b60255f2a1b0ddf64e65`.
The earlier four-file approval did not cover this proposal. The user subsequently
answered the exact one-file question with a direct continuation instruction; that
new scoped approval and fresh backup/file/use/runtime checks were recorded before
removal. Only that journal was removed at 08:52:55 UTC; the other seven archived
journals and private backup were retained. That approval authorized no further deletion.
Preparation commit `5c7c47c`, successful CI `34747715788`, and canonical blob hashes
were recorded under
`/root/rapot-ops/20260913-p31-preflight/release-record.json`; that record is not
a successful deployment. The component rollout uses a separate
`/root/rapot-ops/20260913-p31-frontend/` operation record.

The actual rollout receipt is `deployment.json` in that component operator directory.
It records frontend `967f137` and backend/Compose/current `279aa9f` separately.
Only the frontend image override changed; four protected containers and fixed
environment/Nginx hashes stayed identical. Eight health/SSR GETs passed. Final
free space was **562,618,368 B**, above the unchanged 528 MiB reserve.
The canonical source/capacity proofs were hardlinked from the private preflight
directory; only the **34,902 B** pinned operator was uploaded again. These two
proof files are immutable and must not be edited through either link.

The exact cleanup receipt is `one-journal-removal-result.json` in the preflight
directory. External HTTPS chart/RSC/static-file delivery is recorded separately
in `p31-frontend-public-acceptance.json`: 16 GETs passed at 09:01:55 UTC, including
chart/alarms HTML, ETHUSDT/Kripto RSC props, and 12 JS + 1 CSS files sampled from
the discovered 15 JS + 1 CSS inventory (868,343 B total). It does not assert browser
worker execution
or an exchange/TradingView acceptance test. Final three-document Git SHA/CI, blob
hashes and publication checks belong in the component directory
`documentation-release-record.json`. Documentation publication performs no
application restart, image build, migration or further deletion.

## P1-G2 dependency component rollout — 20 September 2026

The reviewed P1-G2 exception changes frontend package/lock inputs, the audit script
and tests, CI audit configuration and documentation. Its canonical source proof
binds exactly 11 allowed paths against `d79f4cc`, plus the unchanged inherited
frontend test fixture. It keeps backend code, schemas, Dockerfiles, Compose and
the image publication workflow unchanged. This exception does not relax the earlier
P2-1/P3-1 source scopes or authorize an arbitrary dependency rollout.

Source `bbd9377cfd3e8b74f6b02ba23c1c99282ba587bd` passed
[CI 34757348090](https://github.com/Rapto0/Rapot/actions/runs/34757348090) and
[image publication 34757661535](https://github.com/Rapto0/Rapot/actions/runs/34757661535).
The frontend-only operator completed at **08:10:01 UTC**, using digest
`sha256:e312d7aa5e682a7835e4dc7ba3e1b4263f04a64f872f47037814ec4b0ba1f4d0`.
Frontend now records `bbd9377`; backend, Compose, current and `RAPOT_RELEASE`
remain `279aa9f`. Only the frontend image override changed. Four protected container
identities/start times/restart counts and fixed environment/Nginx bytes matched;
the new frontend had zero restarts and all eight health/SSR GETs passed.

Staging uploaded three pinned files into `/root/rapot-ops/20260920-p1g2-frontend/`;
it used no hardlinks. Exact successful workflows, authorized cleanup evidence and
the five-container/config/current snapshot were checked before the first write.
The strict pre-staging requirement was **F > 661,207,283 B**, including one total
2 MiB input/config/evidence allowance and the unchanged 528 MiB reserve. Subsequent
gates debited only actual allocated OPS blocks from that same allowance. Fresh
private configuration copies and the old frontend image were retained for rollback.
No database initializer, migration, restore or backend lifecycle command ran.

The user approved three named archived journals. Two were already absent before
cleanup, for an unverified reason; only the remaining authorized, freshly verified
copy was removed. The private backup remains. Observed free space was
**702,586,880 B** after cleanup and **603,271,168 B** at deploy acceptance. These
are checkpoint measurements. The exact paths, authorization and preservation
checks are in the [continuation plan](RAPOT_DEVAM_PLANI.md).

External public v2 acceptance passed **16 GETs at 08:11:44 UTC**, covering chart/
alarms HTML, ETHUSDT/Kripto RSC props and 12 JS + 1 CSS sampled from 14 JS + 1 CSS;
**948,746 B** were read. The original request stopped at Next's 307 RSC query guard.
The v2 probe supplied the required empty `_rsc` parameter on its fixed navigation
URL and retained redirect refusal. The failed original record remains separate.
This verifies delivery, not browser workers, COMBO arithmetic or alarm execution.

Native v2 acceptance completed at **08:17:07 UTC**, bound to the actual frontend
container, immutable image and source. Linux/x64/musl reported Node **20.20.2**,
Next **16.3.5**, Sharp **0.35.4**, heif metadata **1.23.2** and native libvips
**8.18.6**; Sharp selected the verified native binding, with no global or WASM
fallback. The original probe produced no output because its stdin entry condition
did not run; that failure was preserved and the helper was corrected. The v2
metadata probe decoded no image and made no application mutation. Final runtime
verification retained all expected identities/configuration and **602,435,584 B**
free space, above the fixed reserve. See the separate native/public/final `-v2`
records for these checks; the deploy receipt alone is not their substitute.

The deployment receipt is `deployment.json` in the component OPS directory,
SHA256 `a676adc4549f26819e83874cd679bf9dacbdc04179e442ad9eca8a663f002701`.
Public/native metadata checks and their limits are recorded separately in the
[frontend security review](FRONTEND_DEPENDENCY_SECURITY.md) and continuation
plan. Final document commit/CI, canonical blob hashes and publication checks belong
under `/root/rapot-ops/20260920-p1g2-closure/release-record.json`; the existence of
the deploy receipt does not imply that closure documents have already been published.
DRY_RUN/trading=false/live=false, disabled AI, all databases and rollback resources
remain preserved; no paid upgrade or exchange/TradingView acceptance is implied.

## P3-1 shared portfolio source publication — 20 September 2026

The fifth backtest step changes the separate `backtesting_system.py` CLI and its
synthetic tests/documents. It orders one market's shared cash by day and symbol,
then records all open positions at their last observed closing prices. Missing
calendar days retain explicit mark dates and stale-symbol metadata. It does not
change the scanner, API, frontend, Pine or exchange execution path.

After exact-source CI succeeds, publish the eight reviewed canonical Git files
and the bounded local acceptance record under
`/root/rapot-ops/20260920-p31-portfolio/`. Its `release-record.json` records the
full source/CI identity, Git blob hashes, transferred bytes and before/after
runtime/configuration and HTTPS checks. Require the unchanged 528 MiB reserve
plus a total 2 MiB publication allowance before the first write.

This is an operator source copy. It neither updates the CLI inside existing
containers nor runs it. Production remains frontend `bbd9377`, backend/Compose/
current `279aa9f`; no image pull, service restart, initializer, migration, database
restore or deletion is part of this publication. Actual provider, full CLI/chart,
benchmark/WFA, TradingView and exchange acceptance remain separate. The
[portfolio contract](BACKTEST_PORTFOLIO.md) describes the tested behavior.

## P3-1 final backtest source acceptance — 20 September 2026

The final code step fixes NAV benchmark comparisons, names the window analysis
as rolling buy-and-hold, and adds the isolated full fixture CLI with actual
JSON/CSV/SVG/XLSX reports. Production services do not import this separate CLI.

Publish the 15 canonical source/test/document files, nine verified fixture
artifacts and two small acceptance/measurement manifests only after successful
exact-source CI. The destination is `/root/rapot-ops/20260920-p31-final/`; its
`release-record.json` binds the source commit, CI, canonical hashes, fixture
files, unchanged runtime and fresh HTTPS/capacity checks. The full strategy
measurement stays local/CI; its hash and source/lock identity are bound by the
compact manifest. Require the fixed 528 MiB reserve plus the 2 MiB publication
budget before the first write; no service change, deletion or database action
is included. Frontend `bbd9377`, backend/Compose/current `279aa9f` remain active.

The code and offline acceptance do not certify TradingView compilation/runtime.
On 20 September no browser was connected. Separate current-source acceptance
was completed on 21 September as recorded below; the earlier user reports and
narrow Pine source tests were not used as substitutes.
Deferred real alarm/testnet/order acceptance remains outside this publication.

## P3-1 Pine and P3-2 decision closure — 21 September 2026

The unchanged 1,091-line Pine source was copied into TradingView, checked by
SHA256 before paste, after editor copyback and after reopening the saved private
script. On BINANCE:BTCUSDT / standard Candles / 1D it compiled and rendered the
score table and TF OK status. See [Pine acceptance](PINE_RUNTIME_ACCEPTANCE.md).
No alert was created or changed and no exchange order was sent. P3-2 reviewed
the five backup commits and selected no code/document transplant; its
[decision](BACKUP_BRANCH_REVIEW.md) preserves main and the backup ref.

After exact successful CI, publish only six canonical documents (`AGENTS.md`,
the continuation plan, strategy comparison, this deployment guide, and the two
acceptance/decision documents) plus the small Pine acceptance JSON into
`/root/rapot-ops/20260921-p31-p32-closure/`. Its `release-record.json` records
the exact commit, CI, blob hashes, fresh health/capacity checks and stable
production identity, chained to the 20 September final source receipt.
The local copy is `runtime-data/p31-p32-closure-release-record.json`.
Require the fixed 528 MiB reserve plus 2 MiB publication budget before the first
write; use exclusive versioned files and verify readback hashes. This does not
pull images, restart services, change config/current pointers or touch databases.
Frontend `bbd9377` and backend/Compose/current `279aa9f` remain in place.

## Optional middleware

Create `middleware/.env` or select `RAPOT_MIDDLEWARE_ENV_FILE`, outside Git:

```dotenv
POSTGRES_PASSWORD=<strong-password>
MW_DATABASE_URL=postgresql+psycopg://rapot_middleware:<URL-encoded-password>@postgres:5432/rapot_middleware
MW_WEBHOOK_AUTH_TOKEN=<webhook-credential>
MW_ADMIN_AUTH_TOKEN=<different-management-credential>
MW_INVENTORY_ACCOUNT_ID=production-simulation
```

The password must match in both entries; URL-encode it in `MW_DATABASE_URL`. PostgreSQL
user/database are `rapot_middleware`. No real broker key is needed for the disabled rollout.
Use `config --quiet`, since ordinary Compose config output can expose environment secrets.

```bash
docker compose --profile middleware config --quiet
docker compose --profile middleware build middleware
docker compose --profile middleware up -d --wait --wait-timeout 180 middleware
docker compose --profile middleware logs --tail 100 middleware-migrate middleware
curl --fail http://127.0.0.1:8001/health
```

Alembic head is currently `20260907_0006`. Production refuses missing/old revisions.
Existing unversioned `mw_*` tables are never automatically stamped: back up and verify their
actual schema before an explicit baseline. Historical scope/commission classification rules
in [the middleware guide](MIDDLEWARE.md) remain applicable. Main SQLite uses its separate migration policy.

Stop with `docker compose stop` (include `--profile middleware` for that profile). Do not
use `down -v` during upgrades: it deletes DB volumes. Rollback needs reviewed code/schema
compatibility; never automatically downgrade live data.

## CI and publication

`ci.yml` checks Python/frontend and builds both images. It verifies backend imports without
network access, migrates a disposable PostgreSQL database to Alembic head, starts middleware
with production schema checks and trading disabled, and serves frontend HTML/static assets
from the built container. The separate standalone proxy test uses a local mock API,
including API health and a WebSocket upgrade; the former Flask health proxy is absent.

P2-3 enables Ruff lint/format for all tracked Python sources. Security artifacts contain
Bandit source findings and pip-audit results for the exact active Python lock pins.
Findings are explicitly report-only while triage is open; tool failures, incomplete scope
and invalid reports fail CI. A successful workflow is not evidence of zero vulnerabilities.
Check the security summary/artifact as well as the exact source SHA and workflow result.

P2-3 changes UTC timestamp construction without changing the existing naive-UTC storage
contract or database schema. It requires no manual migration/backfill. The rollout still
requires a fresh verified backup. On the current space-constrained host, a bounded logical
SQL gzip snapshot may be used only after an independent restore verifies integrity, schema,
metadata and typed row-content fingerprints from the same source read transaction.
Transport hashes and row counts alone do not establish a restorable backup. Existing data,
archives and rollback images must be preserved; failed preparation does not permit rollout.

These checks do not validate existing VPS data, the complete Compose network, production
volume permissions, reverse proxy/TLS, or actual broker operations. Complete the cutover
checks above on the authorized server before declaring deployment successful.
`deploy.yml` publishes backend/frontend images with full source SHA tags on release/manual
invocation. It has no server deploy job. Compose above builds locally from the verified
checkout; publishing images does not update the VPS.
