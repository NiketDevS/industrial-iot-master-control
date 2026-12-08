# Implementation state

Updated: 2026-12-08 (Master security and reliability audit)

## Implemented

- TypeScript npm workspaces for a React/Vite frontend, Express API and isolated Edge contract adapter.
- MongoDB collections and indexes for stations, telemetry, latest state, MQTT acknowledgement outbox, alerts, status events, users and audit logs. API shutdown now closes Socket.IO, MQTT and change streams before MongoDB; change-stream errors are handled so polling can continue.
- MQTT TLS client configuration with optional CA/client certificates, MQTT 3.1.1 default matching Edge MQTT.js, QoS 1 wildcard subscriptions, persistent master session, topic/payload station ID checks, exact Edge telemetry/status/ack validation, retained Online/Offline/Maintenance and serial states, duplicate suppression, out-of-order latest-state protection, transaction-backed telemetry/outbox persistence and acknowledgement retry. Template broker hosts are ignored until a real `MQTT_URL` is configured.
- JWT login, server-side role middleware, environment-only admin bootstrap, station registration, bounded fleet/history/analytics endpoints, alert acknowledgement/resolution, alert-rule creation, user list/create and audit API.
- Fleet overview, stations, station detail, coordinate plot, analytics, alerts and administration screens with honest empty states and station CSV export.

## Verification status

The Master/Edge contract, TypeScript monorepo, APIs, and frontend source have been reviewed. The current repo typecheck and production build pass; the production build reports an existing non-blocking chunking warning for `StationViews.tsx`. Nine isolated API helper/config tests pass. No MongoDB, MQTT broker, production, or browser end-to-end tests were run. No Atlas database or MQTT credentials were used, so transaction, change-stream, and real broker interoperability remain unverified. The Edge source contract snapshot is read-only and has not been changed.

## Security and Reliability Audit — 2026-12-08

- API authentication now verifies only HS256 tokens, validates their claims, and reloads the active user and current role for protected requests. Socket sessions are revalidated at connection, disconnected when their account changes, and closed at token expiry.
- Login attempts are rate-limited per account/client address and per client address. Newly created bcrypt credentials enforce the 72-byte input limit and record exact byte length to prevent suffix matching. The user list returns only display fields.
- Station search treats user input as literal text rather than executable regular expressions. Alert rules validate station scope and sensor-specific threshold ranges; invalid dates and missing alert IDs return client errors.
- Latest telemetry follows the Edge monotonic sequence. Late status packets remain in event history but do not roll back the current station status. The ACK retry loop now catches background failures, and Mongo duplicate-key errors return a generic 409 response without logging key values.
- Production MQTT requires `mqtts://`, URL-embedded credentials are rejected in favor of dedicated variables, mTLS certificate/key paths must be paired, and the socket handshake enforces the configured browser origin. Analytics now has a supporting time index. Local MongoDB examples use a replica-set URI.
- Added ten API unit tests. `npm test`, `npm run typecheck`, and `npm run build` passed after the final fixes. The production build retains a non-blocking warning that `StationViews.tsx` is both statically and dynamically imported. Existing uncommitted frontend edits were preserved; the UI detector reported advisory-only design token/grid observations, including a coordinate-grid background documented as intentional.
- **Remaining verification limits:** No live MongoDB, MQTT, or browser acceptance check; dependency advisory scanning was not run. Existing legacy bcrypt hashes lack byte-length metadata, so some older passwords may retain bcrypt's 72-byte truncation ambiguity until the user changes their password. MQTT rejection diagnostics have no retention policy and can grow over time.

## Known gaps

- Alert rule creation is API-only; rule editing/UI, hysteresis/cooldown and offline/stale alert generation are not implemented.
- The readings endpoint exists, station telemetry history now has date filters, bounded pagination and formula-safe CSV export; global history search and cross-station export are not implemented.
- Map view plots configured coordinates, but uses an explicitly illustrative background rather than a geographic tile map; clustering is absent.
- User creation/listing exists, but role editing, deactivation, session revocation and last-admin safeguards are not implemented.
- Audit API exists but no audit UI. Station-list and station-history CSV exports neutralize formula-leading characters; global/date-bounded export is not implemented.
- Socket.IO is authenticated and broadcasts committed readings through MongoDB change streams; it requires replica-set/change-stream support. Reconnect refetch is backed by polling.
- Production readiness, Atlas backup/restore, SMTP, map tiles, hardware/broker acceptance and browser checks remain unverified.

## Next steps

1. Install dependencies and resolve type or build errors.
2. Commit/version the currently untracked Edge shared package and MQTT implementation, then refresh source hashes in `docs/EDGE_CONTRACT.md` if those files change.
3. Connect MongoDB Atlas replica set and MQTT TLS broker, then exercise duplicate/retry/outage flows.
4. Complete alert lifecycle/rule UI, history/export, geographic map, user lifecycle and audit UI.
5. Run automated acceptance and security checks in a configured environment. The current `.env` must use a real broker URL (or leave `MQTT_URL` blank) and a MongoDB replica set.
