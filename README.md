# Airgrid Master Control

A TypeScript multi-station industrial air-quality monitoring app. This repository contains the API, MQTT ingestion worker, React dashboard and an isolated snapshot of the audited `@iot-monitor/shared@1.0.0` contract from `Desktop/iot-distributed-monitor` (see [the contract audit](docs/EDGE_CONTRACT.md)).

## Requirements

- Node.js 20+
- MongoDB replica set (MongoDB Atlas recommended; transactions and change streams are required)
- MQTT broker reachable over TLS (`mqtts://`) with station ACLs allowing subscription to `stations/+/telemetry` and `stations/+/status`, and publish to `stations/{stationId}/telemetry-ack`

## Setup

```sh
cp .env.example .env
# Set MONGODB_URI, JWT_SECRET (at least 24 characters), MQTT_URL and broker credentials.
# Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD (12+ chars) to provision the first admin.
npm install
npm run dev
```

The web app runs at `http://localhost:5173`; the API runs at `http://localhost:4100`. The sample `MQTT_URL` is blank, so ingestion stays disabled until you configure a real broker. Template hosts such as `broker.example.com` are ignored instead of retried, including if they remain in an already copied `.env`. On Ctrl+C, the API closes Socket.IO, MQTT and MongoDB change streams before closing the database. No default login is shipped.

If the bootstrap administrator already exists and you changed its password in `.env`, run `npm run admin:reset-password` to explicitly apply the current `BOOTSTRAP_ADMIN_PASSWORD` to the admin account identified by `BOOTSTRAP_ADMIN_EMAIL`. This command does not print the password and only updates an existing admin with that email.

## Commands

```sh
npm run typecheck
npm run build
npm start
```

The frontend API URL defaults to `http://localhost:4100`. Configure `WEB_ORIGIN` and `VITE_API_URL` for other local or deployed origins.

## MQTT behavior

The worker subscribes to `stations/+/telemetry` and `stations/+/status` at QoS 1 over TLS. It validates the topic and payload station identifiers. Telemetry events are deduplicated by `(stationId, eventId)`. On a MongoDB replica set, the event, latest state, applicable threshold alerts and acknowledgement outbox task are committed in one majority-write transaction. The worker publishes `stations/{stationId}/telemetry-ack` only after commit, then marks the outbox row published. Duplicate events requeue the original successful acknowledgement. Failed acknowledgement publication leaves the task pending for retry.

The telemetry, status, topic and acknowledgement schemas were audited against the local Station Edge source. `capturedAt` is Edge local sensor-ingestion time because Arduino packets carry no clock; Master `receivedAt` is recorded separately. Latest state advances only for a newer captured timestamp. Cloud state comes from retained status/Last Will, serial state is shown separately, and freshness is derived independently. See [docs/EDGE_CONTRACT.md](docs/EDGE_CONTRACT.md) for the source snapshot, MQTT settings and broker-session details.

## Security notes

- Configure TLS and restrictive broker ACLs; do not expose broker credentials to the browser.
- Use a long random `JWT_SECRET` and secret manager in production.
- The environment bootstrap admin is only created if that email does not already exist.
- API responses exclude password hashes. Role checks are enforced server-side.
- Configure HTTPS, network restrictions, MongoDB backup/restore and secret rotation before production use.

## Status

This is an implemented foundation, not a production-verified system. See [docs/IMPLEMENTATION_STATE.md](docs/IMPLEMENTATION_STATE.md) for completion and verification boundaries. The Station Edge source and representative MQTT implementation were audited. Master build and live broker/Atlas interoperability still require dependency installation and configured services.
