# Station Edge contract audit

## Audited source

- Local source tree: `/Users/niketsarkar/Desktop/iot-distributed-monitor`
- Shared package: `@iot-monitor/shared@1.0.0`, Zod `^3.25.36`
- Base Git HEAD: `85174ba60761ad8ad75056466661c0a53e389fec` (`main`)
- Important limitation: the shared package, MQTT implementation and MQTT protocol document are untracked files in that working tree. The commit does not contain them. The hashes below identify the exact working-tree files audited for this Master snapshot.
- No Edge files were edited.

## Contract verified in source

- Topics from `getStationTopics`: `stations/{stationId}/telemetry`, `stations/{stationId}/status`, `stations/{stationId}/telemetry-ack`.
- `StationIdSchema`: trims, then accepts 1–64 alphanumeric, underscore or hyphen characters.
- Telemetry schema v1: `schemaVersion`, nonempty `eventId`, validated `stationId`, positive integer `sequence`, UTC `capturedAt` (`z.string().datetime()`), and `readings` with finite nonnegative `gas`/`baseline`, temperature -40 to 80, humidity 0–100, quality `Good | Moderate | Poor | Very Poor`, and relay `0 | 1`.
- `capturedAt` is Edge local sensor-ingestion time, assigned because the Arduino packet has no clock. It is not a sensor-supplied hardware timestamp. Master stores its own `receivedAt` separately.
- Status schema v1: `stationId`, UTC `timestamp`, `appVersion`, `serialState` (`connected | connecting | disconnected`), `operationalState` (`Online | Offline | Maintenance`), and nullable `lastReadingAt`.
- Status is published retained on connection/state updates. The Last Will publishes retained `operationalState: Offline`; graceful shutdown also publishes `Offline`. The Edge does not depend on periodic MQTT heartbeats.
- Telemetry uses `retain: false` and configurable QoS, default `1`. Status uses retained QoS 1. The Edge subscribes to its acknowledgement topic at QoS 1.
- A valid acknowledgement is `{eventId, stationId, status: "stored", storedAt}`. Only this application acknowledgement marks the Edge outbox item cloud-acknowledged; broker PUBACK does not.
- TLS is enforced (`rejectUnauthorized: true`); CA and client certificates are optional environment-configured values.
- MQTT.js defaults to protocol version 4 (MQTT 3.1.1) in the installed Edge dependency. The Edge sets `clean: false`, but its client ID includes the process ID (`edge-${stationId}-${pid}`), so a process restart uses a different broker session ID. Master defaults to protocol version 4 and uses a stable configured client ID with `clean: false`.

## Master adapter

`packages/edge-contracts/src/index.ts` snapshots the actual schema definitions and topic helper. Zod is pinned to the same compatible major/minor range as the Edge shared package. Contract fixtures cover telemetry, online status, the offline Last Will and acknowledgement. The Master ingestion worker validates both topic and payload IDs with the shared StationId rules. Status fields now remain separate in storage and UI: cloud operational state, serial state, status receipt time and telemetry freshness.

The Edge repository's Phase 2 MQTT test (`apps/station-backend/tests/phase2-mqtt.test.ts`) exercises the Edge outbox, topics, retained status and acknowledgement behavior against an Aedes broker. No Master contract or integration tests were run in this turn.

## Audited file hashes (SHA-256)

| Edge file | SHA-256 |
|---|---|
| `packages/shared/package.json` | `cffa90ff9e787e7c71e26bca23c2f9fb460d161acb7de389a0827a04c526ed1b` |
| `packages/shared/src/index.ts` | `44b1fe39b4b59767488482ddcfb36a5341d178bbea5c4dfcb016b77e800e7024` |
| `packages/shared/src/schemas/mqtt.ts` | `c3ee9b64a7c03889860d8c329050e8108749fef72091b822748e55cb0e80d986` |
| `packages/shared/src/schemas/sensor.ts` | `4d0ba78e5c01d57d727f6accff12e13072a305d8d2656532440ef156eb3ad179` |
| `packages/shared/src/schemas/station.ts` | `92ccd59d4c208db306ccab0b89717b70262f0b2b2d21f3ba6be039cf53b34691` |
| `packages/shared/src/schemas/health.ts` | `3d0e701001546518e4307f97019cfe69a523baaca807e193e1e20806db8e496b` |
| `docs/MQTT_PROTOCOL.md` | `be5b89de68fb4262f2c8b57c8a713abcaa9a09cba4b475af2712bc2aa8ebd6b1` |
| `apps/station-backend/src/config/mqtt.ts` | `b3af853d0ce45c6b2abd0f00eab6c02c1236e2d2db9aca8bb3134145f618ee53` |
| `apps/station-backend/src/services/mqttService.ts` | `8a32ea63f304eaa7de09ec71786eb7efc2562077388ee116e7e105d626fe2358` |
| `apps/station-backend/src/services/sensorIngestionService.ts` | `de821af53252f4f1e455d1966d765b5aa7a63425b5616ab719cd88fd3946b4f0` |

## Follow-up

The Edge files audited here are currently untracked in its Git working tree. If they change before the Edge project is committed/versioned, regenerate this snapshot and hash list before claiming protocol parity. No repository or broker credentials were copied into the Master project.
