# Implementation state

Updated: 2026-12-07 (Station Edge contract audit added)

## Implemented

- TypeScript npm workspaces for a React/Vite frontend, Express API and isolated Edge contract adapter.
- MongoDB collections and indexes for stations, telemetry, latest state, MQTT acknowledgement outbox, alerts, status events, users and audit logs. API shutdown now closes Socket.IO, MQTT and change streams before MongoDB; change-stream errors are handled so polling can continue.
- MQTT TLS client configuration with optional CA/client certificates, MQTT 3.1.1 default matching Edge MQTT.js, QoS 1 wildcard subscriptions, persistent master session, topic/payload station ID checks, exact Edge telemetry/status/ack validation, retained Online/Offline/Maintenance and serial states, duplicate suppression, out-of-order latest-state protection, transaction-backed telemetry/outbox persistence and acknowledgement retry. Template broker hosts are ignored until a real `MQTT_URL` is configured.
- JWT login, server-side role middleware, environment-only admin bootstrap, station registration, bounded fleet/history/analytics endpoints, alert acknowledgement/resolution, alert-rule creation, user list/create and audit API.
- Fleet overview, stations, station detail, coordinate plot, analytics, alerts and administration screens with honest empty states and station CSV export.

## Verification status

Typecheck and production build passed after installing dependencies from the npm mirror. The Vite build emitted a non-blocking large-chunk warning (721.99 kB minified JS). No unit, integration, browser, MongoDB or MQTT tests were run. No Atlas database or MQTT broker credentials were provided, so end-to-end ingestion and transaction behavior are unverified. The Edge source contract has been audited and snapshotted with source hashes; Master fixture tests and live broker interoperability were not run.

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
