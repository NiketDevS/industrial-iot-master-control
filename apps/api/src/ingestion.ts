import mqtt, { type MqttClient } from "mqtt";
import { MqttStatusMessageSchema, MqttTelemetryAckSchema, MqttTelemetryMessageSchema, getStationTopics, StationIdSchema } from "@master/edge-contracts";
import { db, mongoClient } from "./db.js";
import { config, mqttTls } from "./config.js";
import { hasNewerSequence, isNewerEdgeTimestamp } from "./auditHelpers.js";

function topicStation(topic: string, kind: "telemetry" | "status") {
  const match = topic.match(new RegExp(`^stations/([A-Za-z0-9_-]{1,64})/${kind}$`));
  const stationId = match?.[1];
  const parsed = StationIdSchema.safeParse(stationId);
  return parsed.success ? parsed.data : undefined;
}
let mqttState: "disabled" | "connecting" | "connected" | "disconnected" = "disabled";
let ackDrainRunning = false;
function computeReconnectDelay(attemptCount: number) {
  const exponent = Math.max(0, Math.min(attemptCount - 1, 10));
  const base = Math.min(config.MQTT_RECONNECT_MAX_MS, config.MQTT_RECONNECT_MIN_MS * 2 ** exponent);
  return Math.min(config.MQTT_RECONNECT_MAX_MS, base + Math.floor(base * 0.25 * Math.random()));
}
export function ingestionState() { return mqttState; }
export function startIngestion() {
  if (!config.MQTT_URL) { mqttState = "disabled"; console.info("MQTT_URL is unset; ingestion worker is disabled until a broker is configured."); return undefined; }
  let brokerHost = "";
  try { brokerHost = new URL(config.MQTT_URL).hostname.toLowerCase(); } catch { /* handled as an unconfigured URL below */ }
  if (!brokerHost || brokerHost === "example.com" || brokerHost.endsWith(".example.com") || brokerHost.endsWith(".invalid") || brokerHost.endsWith(".test")) {
    mqttState = "disabled";
    console.warn("MQTT_URL is a documentation placeholder or invalid URL; configure a real broker to enable ingestion.");
    return undefined;
  }
  mqttState = "connecting";
  let reconnectAttempts = 0;
  const client = mqtt.connect(config.MQTT_URL, { username: config.MQTT_USERNAME, password: config.MQTT_PASSWORD, ...mqttTls, clientId: config.MQTT_CLIENT_ID, protocolVersion: config.MQTT_PROTOCOL_VERSION, clean: false, keepalive: 30, reconnectPeriod: config.MQTT_RECONNECT_MIN_MS, connectTimeout: 15000, rejectUnauthorized: true });
  client.on("connect", () => { mqttState = "connected"; reconnectAttempts = 0; client.options.reconnectPeriod = config.MQTT_RECONNECT_MIN_MS; client.subscribe(["stations/+/telemetry", "stations/+/status"], { qos: 1 }, (error) => error && console.error("MQTT subscription failed", error.message)); });
  client.on("reconnect", () => { mqttState = "connecting"; reconnectAttempts += 1; client.options.reconnectPeriod = computeReconnectDelay(reconnectAttempts); });
  client.on("message", (topic, payload) => {
    void processMessage(client, topic, payload.toString()).catch((error: unknown) => console.error("MQTT message processing failed", error));
  });
  client.on("error", (error) => console.error("MQTT connection error", error.message));
  const drainAcksSafely = () => {
    void publishPendingAcks(client).catch(() => console.error("MQTT acknowledgement outbox retry failed; it will retry."));
  };
  const retryTimer = setInterval(drainAcksSafely, 5000);
  client.on("close", () => { mqttState = "disconnected"; console.info("MQTT connection closed; reconnecting"); });
  client.once("end", () => clearInterval(retryTimer));
  drainAcksSafely();
  return client;
}
async function processMessage(client: MqttClient, topic: string, raw: string) {
  const telemetryTopicId = topicStation(topic, "telemetry");
  if (telemetryTopicId) {
    let decoded: unknown;
    try { decoded = JSON.parse(raw); } catch { await recordRejection(topic, "Invalid JSON"); return; }
    const result = MqttTelemetryMessageSchema.safeParse(decoded);
    if (!result.success) { await recordRejection(topic, "Telemetry contract validation failed", result.error.flatten()); return; }
    const event = result.data;
    if (event.stationId !== telemetryTopicId) { await recordRejection(topic, "Topic and payload station IDs do not match"); return; }
    const stations = db().collection("stations");
    if (!(await stations.findOne({ stationId: event.stationId, active: true }))) { await recordRejection(topic, "Unknown or inactive station"); return; }
    const receivedAt = new Date();
    const capturedAt = new Date(event.capturedAt);
    const session = mongoClient().startSession();
    try {
      await session.withTransaction(async () => {
        const readings = db().collection("sensor_readings");
        const existing = await readings.findOne({ stationId: event.stationId, eventId: event.eventId }, { session });
        if (!existing) {
          await readings.insertOne({ ...event, capturedAt, receivedAt, insertedAt: new Date() }, { session });
          const latest = await db().collection("station_latest_state").findOne({ stationId: event.stationId }, { session });
          // Edge sequence is monotonic and avoids equal-millisecond timestamps leaving stale latest state.
          if (!latest || hasNewerSequence(event.sequence, Number(latest.sequence))) await db().collection("station_latest_state").updateOne({ stationId: event.stationId }, { $set: { stationId: event.stationId, eventId: event.eventId, sequence: event.sequence, capturedAt, receivedAt, readings: event.readings } }, { upsert: true, session });
        }
        // Reading and acknowledgement task commit atomically on Atlas replica sets.
        const priorAck = await db().collection("ack_outbox").findOne({ stationId: event.stationId, eventId: event.eventId }, { session });
        if (priorAck?.status === "published") await db().collection("ack_outbox").updateOne({ _id: priorAck._id }, { $set: { status: "stored", lastRequestedAt: new Date() }, $unset: { publishedAt: "" } }, { session });
        else await db().collection("ack_outbox").updateOne({ stationId: event.stationId, eventId: event.eventId }, { $setOnInsert: { stationId: event.stationId, eventId: event.eventId, status: "stored", createdAt: new Date(), attempts: 0 } }, { upsert: true, session });
          const rules = await db().collection("alert_rules").find({ active: true, scope: { $in: ["fleet", event.stationId] } }, { session }).toArray();
          const metrics: Record<string, number> = { gas: event.readings.gas, temperature: event.readings.temperature, humidity: event.readings.humidity };
          for (const rule of rules) {
            const value = metrics[String(rule.metric)];
            if (value === undefined) continue;
            const threshold = Number(rule.threshold);
            const triggered = rule.operator === "above" ? value > threshold : value < threshold;
            if (triggered) await db().collection("alerts").updateOne({ stationId: event.stationId, eventId: event.eventId, ruleId: String(rule._id) }, { $setOnInsert: { stationId: event.stationId, stationName: (await stations.findOne({ stationId: event.stationId }, { projection: { name: 1 }, session }))?.name, eventId: event.eventId, ruleId: String(rule._id), title: String(rule.name), message: `${rule.metric} reading ${value} ${rule.operator} configured limit ${threshold}.`, status: "open", createdAt: new Date(), value, threshold } }, { upsert: true, session });
          }
      }, { readConcern: { level: "majority" }, writeConcern: { w: "majority" } });
    } finally { await session.endSession(); }
    await publishPendingAcks(client);
    return;
  }
  const statusTopicId = topicStation(topic, "status");
  if (!statusTopicId) { await recordRejection(topic, "Unexpected MQTT topic"); return; }
  let status: unknown;
  try { status = JSON.parse(raw); } catch { await recordRejection(topic, "Invalid JSON"); return; }
  const result = MqttStatusMessageSchema.safeParse(status);
  if (!result.success) { await recordRejection(topic, "Station status contract validation failed", result.error.flatten()); return; }
  const statusRecord = result.data;
  if (statusRecord.stationId !== statusTopicId) { await recordRejection(topic, "Topic and payload station IDs do not match"); return; }
  const stations = db().collection("stations");
  const currentStation = await stations.findOne({ stationId: statusTopicId }, { projection: { lastStatusEdgeAt: 1 } });
  if (!currentStation) { await recordRejection(topic, "Unknown station status"); return; }
  const receivedAt = new Date();
  const edgeTimestamp = new Date(statusRecord.timestamp);
  await db().collection("station_status_events").insertOne({ stationId: statusTopicId, payload: statusRecord, edgeTimestamp, receivedAt });
  if (isNewerEdgeTimestamp(edgeTimestamp, currentStation.lastStatusEdgeAt as Date | undefined)) {
    await stations.updateOne(
      { stationId: statusTopicId, $or: [{ lastStatusEdgeAt: { $exists: false } }, { lastStatusEdgeAt: { $lt: edgeTimestamp } }] },
      { $set: { lastStatusReceivedAt: receivedAt, lastStatusEdgeAt: edgeTimestamp, latestStatus: statusRecord, operationalState: statusRecord.operationalState, serialState: statusRecord.serialState, edgeAppVersion: statusRecord.appVersion, edgeLastReadingAt: statusRecord.lastReadingAt ? new Date(statusRecord.lastReadingAt) : null } },
    );
  }
}
async function publishPendingAcks(client: MqttClient) {
  if (!client.connected || ackDrainRunning) return;
  ackDrainRunning = true;
  const pending = db().collection("ack_outbox");
  try {
    const cursor = pending.find({ status: "stored" }).sort({ createdAt: 1 }).limit(100);
    for await (const row of cursor) {
      const ackResult = MqttTelemetryAckSchema.safeParse({ eventId: row.eventId, stationId: row.stationId, status: "stored", storedAt: new Date(row.createdAt).toISOString() });
      if (!ackResult.success) continue;
      const topics = getStationTopics(row.stationId);
      await new Promise<void>((resolve, reject) => client.publish(topics.telemetryAck, JSON.stringify(ackResult.data), { qos: 1, retain: false }, (err) => err ? reject(err) : resolve()));
      await pending.updateOne({ _id: row._id }, { $set: { status: "published", publishedAt: new Date() }, $inc: { attempts: 1 } });
    }
  } finally { ackDrainRunning = false; }
}
async function recordRejection(topic: string, reason: string, details?: unknown) {
  await db().collection("ingestion_rejections").insertOne({ topic, reason, details, receivedAt: new Date() });
}
