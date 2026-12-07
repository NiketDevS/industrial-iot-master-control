# Edge contract fixtures

These payloads mirror the representative v1 examples in the audited local `docs/MQTT_PROTOCOL.md` and match `@iot-monitor/shared@1.0.0`. The Edge MQTT test constructs telemetry through its actual ingestion service and exercises retained online status, the offline Last Will, topics and acknowledgements against an Aedes broker. These fixtures are checked into the Master adapter for future fixture-driven tests; no Master tests were run in this session.
