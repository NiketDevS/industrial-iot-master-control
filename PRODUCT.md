# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated to the supplied project specification: TypeScript monorepo, React + Vite frontend, Express API, MongoDB, MQTT and Socket.IO.

## Users

Operators monitor fleet state and investigate alerts. Administrators register stations, manage users and configure alert rules. Viewers have read-only access.

## Product Purpose

A central cloud application for monitoring multiple autonomous industrial air-quality stations. It stores validated station telemetry and enables fleet-wide monitoring, historical analysis and operational response. Station Edge installations remain autonomous during cloud outages.

## Positioning

Fleet monitoring is backed by durable central storage and an application-level MQTT acknowledgement only after the telemetry event and acknowledgement task commit.

## Operating Context

Operators scan fleet-wide station status and telemetry freshness, then inspect an individual station or alert. Sensor status, cloud status, telemetry freshness and data receipt time must remain distinct. The station map plots configured coordinates only.

## Capabilities and Constraints

The provided repository prompt is the feature specification. The available local AQI project is a Bluetooth/serial single-station application, not the specified MQTT Station Edge implementation. The supplied telemetry example is isolated in a provisional adapter; the actual Edge schema, status payload, session behavior and calibration are unverified. No station values, map locations, live metrics or account credentials are fabricated.
