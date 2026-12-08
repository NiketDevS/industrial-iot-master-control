# Airgrid Master Control

A TypeScript multi-station industrial air-quality monitoring platform for supervising autonomous **Station Edge** nodes across facilities. The monorepo includes a shared Zod contract package, an Express + Socket.IO API with an MQTT TLS ingestion worker, a MongoDB persistence layer, and a React + Vite operational dashboard.

---

## Table of Contents

- [Architecture & Data Flow](#architecture--data-flow)
- [Monorepo Structure](#monorepo-structure)
- [Features](#features)
- [Prerequisites](#prerequisites)
- [Environment Configuration](#environment-configuration)
- [Getting Started](#getting-started)
- [NPM Scripts](#npm-scripts)
- [MQTT Protocol & Ingestion Behavior](#mqtt-protocol--ingestion-behavior)
- [MongoDB Collections & Indexes](#mongodb-collections--indexes)
- [REST API & Socket.IO Reference](#rest-api--socketio-reference)
- [Role-Based Access Control (RBAC)](#role-based-access-control-rbac)
- [Troubleshooting](#troubleshooting)
- [Security & Design Notes](#security--design-notes)
- [Related Documentation](#related-documentation)

---

## Architecture & Data Flow

```mermaid
flowchart LR
    Edge["Station Edge Devices"] -->|"MQTT QoS 1 over TLS: telemetry and status"| Broker["MQTT Broker"]
    Broker -->|"stations/+/telemetry and status"| Worker["API Ingestion Worker"]
    Worker -->|"stations/{stationId}/telemetry-ack"| Broker
    Worker -->|"Atomic Transaction: readings, state, outbox, alerts"| Mongo[("MongoDB Replica Set")]
    Mongo -->|"Change Streams"| Socket["Socket.IO Server"]
    API["Express REST API"] <--> Mongo
    Socket -->|"fleet:updated and alerts:updated"| Web["React Dashboard (Vite)"]
    API <-->|"JWT and JSON"| Web
```

Both testing tools (such as **MQTTX**) and the backend ingestion worker connect as separate clients to the **same MQTT broker**. The backend subscribes directly to station topics—data is ingested from the broker, validated against `@master/edge-contracts`, persisted atomically in MongoDB, and pushed to connected browsers over Socket.IO.

---

## Monorepo Structure

```text
industrial-iot-master-control/
├── apps/
│   ├── api/                          # Express REST API, Socket.IO server, MQTT ingestion worker
│   │   └── src/
│   │       ├── auth.ts               # JWT verification, RBAC middleware, login, audit logger
│   │       ├── config.ts             # Zod-validated environment config & TLS cert loading
│   │       ├── db.ts                 # MongoDB client lifecycle & index creation
│   │       ├── index.ts              # HTTP routes, Socket.IO auth, change streams, graceful shutdown
│   │       ├── ingestion.ts          # MQTT subscriber, atomic ingestion transaction, ACK outbox
│   │       └── scripts/
│   │           └── resetBootstrapAdmin.ts
│   └── web/                          # React 19 + TypeScript + Vite dashboard
│       └── src/
│           ├── App.tsx               # App shell, navigation, auth/login, fleet overview
│           ├── types.ts              # Shared UI types, tone helpers, UTC & CSV utilities
│           ├── styles.css            # Enterprise design system & responsive layouts
│           └── components/
│               ├── Badges.tsx        # Metric, StatePill, Freshness, Sensor primitives
│               ├── MapView.tsx       # Interactive Leaflet map + edge-aware hover details card
│               ├── StationViews.tsx  # Station table rows, detail page, history table, add modal
│               ├── OperationsViews.tsx # Analytics, Alerts/Alert Rules, Admin Users & Audit UI
│               └── HelpDialog.tsx    # Protocol & status reference modal
├── packages/
│   └── edge-contracts/               # Snapshot of @iot-monitor/shared@1.0.0 Zod schemas & fixtures
│       ├── src/index.ts
│       └── fixtures/
├── docs/
│   ├── EDGE_CONTRACT.md              # Edge source audit & SHA-256 checksums
│   └── IMPLEMENTATION_STATE.md       # Implemented capabilities, verification state & gaps
├── .env.example                      # Environment template
├── DESIGN.md                         # UI & operational display rules
├── PRODUCT.md                        # Product scope & constraints
└── package.json                      # npm workspaces root configuration
```

---

## Features

### Fleet Overview & Station Registry
- **KPI Summary Cards**: Registered stations, online stations (from retained MQTT status / Last Will), stations needing attention (stale or missing telemetry), and open alerts.
- **Fleet Trends Chart**: Interactive Recharts area graph (`24h`, `7d`, `30d`) with a toggle between average **Gas** readings and **Temperature (°C)**.
- **Station Table**: Search by name, `stationId`, or facility; filter presets (`All stations`, `Online`, `Needs attention`, `Active only`); latest telemetry preview (`Gas`, `Temp`, `Quality`); pagination; and formula-injection-safe CSV export.

### Interactive Station Map (`Leaflet`)
- **Keyless Map Backgrounds**: Uses Esri ArcGIS tile layers (**Light map** via `World_Topo_Map`, **Street map** via `World_Street_Map`, and **Satellite** via `World_Imagery`) with no API key required, plus an optional `VITE_MAP_TILE_URL` override and an offline coordinate-grid fallback.
- **Status-Colored Markers**: Circular status dots anchored directly at administrator-configured `[latitude, longitude]` coordinates (`Online`, `Maintenance`, `Offline`, `Unknown`) with open-alert indicators.
- **Hover / Focus Details Card**: Edge-aware popover (`role="tooltip"`) displaying station name, ID, facility, cloud/serial/freshness statuses, all 6 telemetry values, timestamps, Edge app version, coordinates, and direct navigation to the station detail view.
- **Controls**: Filter by station state, zoom (`+`, `-`, `Fit all stations`), and a quick-jump station selector strip (`flyTo`).

### Station Detail & Telemetry History
- **Distinct Operational Indicators**: Keeps **Cloud state** (retained MQTT/LWT), **Serial sensor state** (`connected` / `connecting` / `disconnected`), **Data freshness** (`Fresh` / `Stale` / `No data`), and timestamps (`capturedAt` vs `receivedAt`) explicitly separated.
- **Live Sensor Cards**: Gas reading (unitless pending calibration), baseline, temperature (`°C`), humidity (`% RH`), air quality category (`Good` / `Moderate` / `Poor` / `Very Poor`), and relay state (`On` / `Off`).
- **Telemetry History**: UTC timestamps, date-range filtering, paginated event table, and formula-safe CSV export (`{stationId}-telemetry.csv`).
- **Station Actions Menu**: Refresh live state, copy `stationId`, or jump directly to the station on the map.

### Analytics, Alerts & Administration
- **Analytics**: Period averages/peaks for gas and temperature plus a clickable per-station reporting coverage table.
- **Alert Center**: View `Open only` or `All history` alerts, acknowledge or resolve events with optional investigation notes (`operator` / `admin`), and inspect or create threshold **Alert Rules** (`gas`, `temperature`, `humidity`; `above`/`below`; fleet-wide or per-station scope).
- **Administration**: Live MongoDB and MQTT worker status, user directory and account provisioning (`POST /api/admin/users`), and a paginated security **Audit Trail** viewer (`GET /api/admin/audit`).

---

## Prerequisites

- **Node.js 20+** and **npm** (workspaces enabled)
- **MongoDB Replica Set** (such as **MongoDB Atlas** or a local replica set)—required because telemetry ingestion uses multi-document ACID transactions (`session.withTransaction`) and Socket.IO broadcasts rely on MongoDB change streams (`collection.watch()`)
- **MQTT Broker over TLS (`mqtts://`)** (optional during initial UI-only testing, required for live ingestion) with station ACLs allowing:
  - Subscribe: `stations/+/telemetry`, `stations/+/status`
  - Publish: `stations/{stationId}/telemetry-ack`

---

## Environment Configuration

Copy `.env.example` to `.env` in the repository root and configure the values for your environment:

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Runtime mode (`development`, `production`, etc.). |
| `API_PORT` | No | `4100` | Port for the Express API and Socket.IO server. |
| `WEB_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin for API and Socket.IO connections. |
| `MONGODB_URI` | Yes | `mongodb://127.0.0.1:27017/?replicaSet=rs0` | MongoDB replica set connection URI (e.g., Atlas `mongodb+srv://...`). |
| `MONGODB_DATABASE` | No | `industrial_iot_master` | Target MongoDB database name. |
| `JWT_SECRET` | Yes | — | Signing secret for JWT tokens (**minimum 24 characters**). |
| `JWT_EXPIRES_IN` | No | `8h` | JWT token expiration duration. |
| `BOOTSTRAP_ADMIN_EMAIL` | Recommended | — | Initial admin email created on startup if no user with that email exists. |
| `BOOTSTRAP_ADMIN_PASSWORD` | Recommended | — | Initial admin password (**minimum 12 characters**). |
| `MQTT_URL` | For MQTT | — | Broker URL (`mqtts://host:8883`). Leave blank to disable ingestion; template hosts (`example.com`, `*.example.com`, `*.invalid`, `*.test`) are ignored. |
| `MQTT_USERNAME` | When `MQTT_URL` is set | — | MQTT broker username. |
| `MQTT_PASSWORD` | When `MQTT_URL` is set | — | MQTT broker password. |
| `MQTT_CLIENT_ID` | No | `master-control-ingest` | Persistent MQTT client ID (`clean: false`). Must be unique among all clients on the broker. |
| `MQTT_PROTOCOL_VERSION` | No | `4` | MQTT protocol version (`4` = MQTT 3.1.1, `5` = MQTT 5). |
| `MQTT_RECONNECT_MIN_MS` | No | `1000` | Minimum reconnect backoff (ms). |
| `MQTT_RECONNECT_MAX_MS` | No | `60000` | Maximum reconnect backoff (ms) with jitter. |
| `MQTT_CA_PATH` | For custom CA | — | Filesystem path to CA certificate (`ca.crt`) for self-signed/private broker TLS. |
| `MQTT_CLIENT_CERT_PATH` | For mTLS | — | Optional client certificate path for mutual TLS. |
| `MQTT_CLIENT_KEY_PATH` | For mTLS | — | Optional client private key path for mutual TLS. |
| `EXPECTED_REPORTING_INTERVAL_SECONDS` | No | `300` | Threshold used to mark latest telemetry as `fresh` vs `stale` (seconds). |
| `VITE_API_URL` | No | `http://localhost:4100` | API base URL used by the React frontend. |
| `VITE_MAP_TILE_URL` | No | — | Optional custom Leaflet `{z}/{x}/{y}` tile URL overriding the default Light map layer. |

---

## Getting Started

1. **Install dependencies**
   ```sh
   npm install
   ```

2. **Create `.env`**
   ```sh
   cp .env.example .env
   ```
   Set at minimum `MONGODB_URI`, a random 24+ character `JWT_SECRET`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` (12+ chars). If connecting to an MQTT broker, set `MQTT_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD`, and `MQTT_CA_PATH` (if using a custom/self-signed CA).

3. **Start development servers**
   ```sh
   npm run dev
   ```
   - Frontend (Vite): `http://localhost:5173`
   - Backend API & Socket.IO: `http://localhost:4100`

4. **Sign in & register your stations**
   - Sign in using your `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.
   - Open **Stations** (or **Overview**) → **Add station** and register each station's exact `stationId` (e.g., `PLANT001`), facility, and optional latitude/longitude coordinates.
   - **Important**: Incoming MQTT messages for unregistered or inactive stations are rejected by the ingestion worker until the station is registered.

5. **Production build & run**
   ```sh
   npm run typecheck
   npm run build
   npm start
   ```

6. **Reset bootstrap administrator password (optional)**
   If the bootstrap admin user already exists and you updated `BOOTSTRAP_ADMIN_PASSWORD` in `.env`:
   ```sh
   npm run admin:reset-password
   ```

---

## NPM Scripts

| Command | Description |
|---|---|
| `npm run dev` | Builds `@master/edge-contracts` (`predev`), then runs API (`tsx watch`) and Vite dev server concurrently. |
| `npm run dev:api` | Runs only the API server in watch mode. |
| `npm run dev:web` | Runs only the Vite web app (`--host 0.0.0.0`). |
| `npm run build:contracts` | Compiles `@master/edge-contracts`. |
| `npm run build` | Builds `@master/edge-contracts`, `@master/web` (`dist/`), and `@master/api` (`dist/`). |
| `npm run start` | Runs the compiled API server (`node apps/api/dist/index.js`). |
| `npm run typecheck` | Builds contracts (`pretypecheck`) and runs `tsc --noEmit` across all three workspaces. |
| `npm test` | Runs local API unit tests for validation, security helpers and ingestion ordering. |
| `npm run admin:reset-password` | Creates or updates the bootstrap administrator password from `.env`. |

---

## MQTT Protocol & Ingestion Behavior

Contracts are defined in [`packages/edge-contracts/src/index.ts`](packages/edge-contracts/src/index.ts) and verified against [`packages/edge-contracts/fixtures/`](packages/edge-contracts/fixtures/README.md).

### Topics

| Topic | Direction | QoS | Retain | Purpose |
|---|---|---|---|---|
| `stations/{stationId}/telemetry` | Edge → Master | `1` | `false` | Validated sensor reading batch item |
| `stations/{stationId}/status` | Edge → Master | `1` | `true` | Station online/offline/maintenance & serial state (and LWT) |
| `stations/{stationId}/telemetry-ack` | Master → Edge | `1` | `false` | Application-level durability ACK emitted after DB commit |

`stationId` is validated against `^[A-Za-z0-9_-]{1,64}$` and must match between the MQTT topic and JSON payload.

### Sample Payloads

**Telemetry (`stations/PLANT001/telemetry`)**
```json
{
  "schemaVersion": 1,
  "eventId": "edge-fixture-event-0001",
  "stationId": "PLANT001",
  "sequence": 10521,
  "capturedAt": "2026-12-07T07:10:00.000Z",
  "readings": {
    "gas": 170,
    "baseline": 140,
    "temperature": 26.7,
    "humidity": 51,
    "quality": "Moderate",
    "relay": 0
  }
}
```
> Constraints: `gas >= 0`, `baseline >= 0`, `-40 <= temperature <= 80`, `0 <= humidity <= 100`, `quality` in `["Good", "Moderate", "Poor", "Very Poor"]`, `relay` in `[0, 1]`.

**Status (`stations/PLANT001/status`)**
```json
{
  "schemaVersion": 1,
  "stationId": "PLANT001",
  "timestamp": "2026-12-07T07:10:00.000Z",
  "appVersion": "2.0.0",
  "serialState": "connected",
  "operationalState": "Online",
  "lastReadingAt": "2026-12-07T07:09:58.000Z"
}
```
> Constraints: `serialState` in `["connected", "connecting", "disconnected"]`, `operationalState` in `["Online", "Offline", "Maintenance"]`, `lastReadingAt` nullable ISO datetime.

**Acknowledgement (`stations/PLANT001/telemetry-ack`)**
```json
{
  "eventId": "edge-fixture-event-0001",
  "stationId": "PLANT001",
  "status": "stored",
  "storedAt": "2026-12-07T07:10:02.000Z"
}
```

### Transactional Guarantees
1. **Deduplication**: `(stationId, eventId)` is uniquely indexed on `sensor_readings`. Duplicate deliveries do not insert duplicate readings; any prior `published` entry in `ack_outbox` is reset to `stored` so the station receives its acknowledgement again.
2. **Latest State Monotonicity**: `station_latest_state` follows the Edge's monotonic per-station `sequence`, so readings with equal-millisecond timestamps still advance correctly. Late status packets are retained in event history but cannot replace a newer status snapshot.
3. **Outbox-Backed ACKs**: The reading, latest state, applicable threshold alerts, and `ack_outbox` record commit inside one MongoDB transaction (`majority` read/write concern). ACKs are published only after commit, with a 5-second retry loop for unpublished ACKs.
4. **Rejections**: Malformed JSON, Zod contract failures, topic/payload ID mismatches, and unknown/inactive station IDs are recorded in `ingestion_rejections`.

---

## MongoDB Collections & Indexes

Defined in [`apps/api/src/db.ts`](apps/api/src/db.ts) and [`apps/api/src/ingestion.ts`](apps/api/src/ingestion.ts):

| Collection | Indexes / Key Fields | Purpose |
|---|---|---|
| `stations` | `{ stationId: 1 }` (unique) | Registered station metadata, coordinates, latest status summary |
| `station_latest_state` | `{ stationId: 1 }` (unique) | Latest telemetry snapshot per station |
| `sensor_readings` | `{ stationId: 1, eventId: 1 }` (unique), `{ stationId: 1, capturedAt: -1 }` | Persisted historical telemetry events |
| `ack_outbox` | `{ stationId: 1, eventId: 1 }` (unique), `{ status: 1, createdAt: 1 }` | Outbox queue for pending MQTT `telemetry-ack` messages |
| `station_status_events` | `{ stationId: 1, receivedAt: -1 }` | Audit history of incoming MQTT status packets |
| `alerts` | `{ status: 1, createdAt: -1 }`, `{ stationId: 1, eventId: 1, ruleId: 1 }` (unique, sparse) | Triggered threshold alerts & investigation notes |
| `alert_rules` | `{ name: 1 }` (unique) | Configured metric threshold rules |
| `users` | `{ email: 1 }` (unique) | User accounts with bcrypt password hashes and RBAC role |
| `audit_logs` | `{ createdAt: -1 }` | Login and privileged mutation audit entries |
| `ingestion_rejections` | — | Diagnostic log for rejected/invalid MQTT payloads |

---

## REST API & Socket.IO Reference

All protected routes require `Authorization: Bearer <token>`.

### REST Endpoints

| Method | Path | Role Required | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ status, database, mqtt, time }`. |
| `POST` | `/api/auth/login` | Public | Authenticates email/password and returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Authenticated | Returns current `{ user }`. |
| `GET` | `/api/fleet` | Authenticated | Aggregated station list with latest readings, freshness, and summary counts. |
| `GET` | `/api/stations` | Authenticated | Paginated station search (`?q=&page=&limit=`). |
| `POST` | `/api/stations` | `admin` | Registers a new station (validates ID and paired coordinates). |
| `GET` | `/api/stations/:stationId/readings` | Authenticated | Paginated, date-filtered telemetry history (`?from=&to=&page=&limit=`). |
| `GET` | `/api/alerts` | Authenticated | Lists alerts (optional `?status=open`). |
| `PATCH` | `/api/alerts/:id` | `operator`, `admin` | Updates alert status (`acknowledged` / `resolved`) and appends optional note. |
| `GET` | `/api/alert-rules` | Authenticated | Lists configured alert rules. |
| `POST` | `/api/alert-rules` | `admin` | Creates a threshold alert rule (`metric`, `operator`, `threshold`, `scope`). |
| `GET` | `/api/analytics/overview` | Authenticated | Aggregated hourly/daily gas & temperature buckets (`?range=24h\|7d\|30d`). |
| `GET` | `/api/admin/users` | `admin` | Lists users excluding password hashes (`?page=&limit=`). |
| `POST` | `/api/admin/users` | `admin` | Creates a new user (`password` min 12 chars, `role`). |
| `GET` | `/api/admin/audit` | `admin` | Paginated audit trail entries (`?page=&limit=`). |

### Socket.IO Events
- Connect with `{ auth: { token }, transports: ["websocket"] }`.
- Server broadcasts to the authenticated `fleet` room on MongoDB change-stream events:
  - `fleet:updated` (triggered on `sensor_readings` changes)
  - `alerts:updated` (triggered on `alerts` changes)

---

## Role-Based Access Control (RBAC)

| Capability | `viewer` | `operator` | `admin` |
|---|---|---|---|
| View fleet, map, station history, analytics, alert rules | Yes | Yes | Yes |
| Acknowledge / resolve alerts & add investigation notes | No | Yes | Yes |
| Register stations | No | No | Yes |
| Create alert rules | No | No | Yes |
| List/create users & view audit trail | No | No | Yes |

---

## Troubleshooting

- **Dashboard shows `MQTT not configured`**
  - `MQTT_URL` in `.env` is empty or still uses a placeholder domain (`broker.example.com`). Set a real `mqtts://` URL and restart the API.
- **Dashboard shows `MQTT unavailable`**
  - Verify `MQTT_URL`, `MQTT_USERNAME`, and `MQTT_PASSWORD` in `.env`.
  - Confirm `MQTT_CLIENT_ID` does not match another connected client (such as MQTTX).
  - If using a self-signed CA (`ca.crt`), verify `MQTT_CA_PATH` points to the certificate file and that the broker certificate's Subject Alternative Name (SAN) includes the broker IP or hostname used in `MQTT_URL` (`rejectUnauthorized: true` is enforced).
- **Telemetry shows in MQTTX, but not in the dashboard**
  - Check that the station's exact `stationId` (e.g., `PLANT001`) is registered and active in **Stations**; otherwise messages are rejected into MongoDB's `ingestion_rejections` collection.
  - Ensure `MONGODB_URI` points to a replica set (transactions and change streams fail on standalone MongoDB instances).
- **Map shows `Map tiles unreachable · Showing coordinate grid`**
  - Ensure the browser has internet access to `server.arcgisonline.com` (or configure an internal tile server via `VITE_MAP_TILE_URL`).

---

## Security & Design Notes

- **No fabricated units**: Gas and baseline values are preserved directly from the Edge contract without unverified unit labels (such as `ppm`), as documented in [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md).
- **CSV Formula Protection**: Exported station lists and telemetry history prefix leading `=`, `+`, `-`, `@`, `\t`, or `\r` characters to mitigate spreadsheet formula injection.
- **Credential Isolation**: Broker credentials, CA/mTLS files, and `JWT_SECRET` stay strictly server-side; API responses never include password hashes. MQTT credentials belong in their dedicated environment variables, and production broker URLs must use `mqtts://`.
- **Authentication**: Login attempts are rate-limited per account and client address. API authorization reloads the active account and role for each request, so disabled accounts and role changes take effect immediately. New bcrypt passwords are limited to 72 UTF-8 bytes, with their exact byte length stored to prevent suffix matching. Legacy hashes without length metadata may require a password reset to remove bcrypt truncation ambiguity.
- **MongoDB Defaults**: The local URI includes `replicaSet=rs0`, because this application depends on transactions and change streams. A standalone local MongoDB server is not sufficient.
- **Production Hardening**: Before production deployment, replace the sample `JWT_SECRET`, remove or rotate bootstrap credentials, enforce HTTPS/TLS termination, restrict `WEB_ORIGIN`, and configure MongoDB backups and broker ACLs.

---

## Related Documentation

- [`DESIGN.md`](DESIGN.md) — Visual direction and telemetry state separation rules
- [`PRODUCT.md`](PRODUCT.md) — Product scope, user roles, and constraints
- [`docs/EDGE_CONTRACT.md`](docs/EDGE_CONTRACT.md) — Audited `@iot-monitor/shared@1.0.0` contract details & file hashes
- [`docs/IMPLEMENTATION_STATE.md`](docs/IMPLEMENTATION_STATE.md) — Implementation checklist and verification boundary notes
