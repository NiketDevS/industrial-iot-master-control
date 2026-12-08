import assert from "node:assert/strict";
import test from "node:test";
import {
  AlertRuleInputSchema,
  SessionClaimsSchema,
  createFixedWindowLimiter,
  escapeRegexLiteral,
  hasNewerSequence,
  isDuplicateKeyError,
  isNewerEdgeTimestamp,
} from "../src/auditHelpers.js";

process.env.NODE_ENV = "test";
process.env.API_PORT = "4100";
process.env.WEB_ORIGIN = "http://localhost:5173";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/?replicaSet=rs0";
process.env.MONGODB_DATABASE = "unit_test_only";
process.env.JWT_SECRET = "test-only-secret-with-adequate-length";
process.env.JWT_EXPIRES_IN = "8h";
process.env.BOOTSTRAP_ADMIN_EMAIL = "";
process.env.BOOTSTRAP_ADMIN_PASSWORD = "";
process.env.MQTT_URL = "";
process.env.MQTT_CA_PATH = "";
process.env.MQTT_USERNAME = "";
process.env.MQTT_PASSWORD = "";
process.env.MQTT_CLIENT_CERT_PATH = "";
process.env.MQTT_CLIENT_KEY_PATH = "";
process.env.MQTT_CLIENT_ID = "unit-test-ingest";
process.env.MQTT_PROTOCOL_VERSION = "4";
process.env.MQTT_RECONNECT_MIN_MS = "1000";
process.env.MQTT_RECONNECT_MAX_MS = "60000";
process.env.EXPECTED_REPORTING_INTERVAL_SECONDS = "300";
const { envSchema } = await import("../src/config.js");

test("station search text is escaped as a literal regular expression", () => {
  const escaped = escapeRegexLiteral("PLANT.*(1)");
  assert.equal(new RegExp(escaped).test("PLANT.*(1)"), true);
  assert.equal(new RegExp(escaped).test("PLANTxx1"), false);
});

test("latest telemetry uses the monotonic Edge sequence", () => {
  assert.equal(hasNewerSequence(10, 9), true);
  assert.equal(hasNewerSequence(9, 10), false);
  assert.equal(hasNewerSequence(10, 10), false);
  assert.equal(hasNewerSequence(1, undefined), true);
});

test("older status timestamps cannot replace a newer retained status", () => {
  assert.equal(isNewerEdgeTimestamp(new Date("2026-12-08T00:00:01.000Z"), new Date("2026-12-08T00:00:00.000Z")), true);
  assert.equal(isNewerEdgeTimestamp(new Date("2026-12-08T00:00:00.000Z"), new Date("2026-12-08T00:00:01.000Z")), false);
});

test("Mongo duplicate-key failures are recognized without inspecting sensitive error text", () => {
  assert.equal(isDuplicateKeyError({ code: 11000, message: "duplicate" }), true);
  assert.equal(isDuplicateKeyError({ code: 13, message: "unauthorized" }), false);
  assert.equal(isDuplicateKeyError("duplicate"), false);
});

test("session claims require a valid object ID and known role", () => {
  assert.equal(SessionClaimsSchema.safeParse({ id: "507f1f77bcf86cd799439011", email: "a@example.com", name: "A", role: "admin", iat: 1, exp: 2 }).success, true);
  assert.equal(SessionClaimsSchema.safeParse({ id: "invalid", email: "a@example.com", name: "A", role: "admin" }).success, false);
  assert.equal(SessionClaimsSchema.safeParse({ id: "507f1f77bcf86cd799439011", email: "a@example.com", name: "A", role: "root" }).success, false);
});

test("alert thresholds are restricted to the sensor's supported range", () => {
  const base = { name: "Temperature high", metric: "temperature", operator: "above", threshold: 80, scope: "fleet" };
  assert.equal(AlertRuleInputSchema.safeParse(base).success, true);
  assert.equal(AlertRuleInputSchema.safeParse({ ...base, threshold: 81 }).success, false);
  assert.equal(AlertRuleInputSchema.safeParse({ ...base, scope: { $ne: "fleet" } }).success, false);
});

test("login limiter blocks attempts until its window expires and clears on success", () => {
  const limiter = createFixedWindowLimiter(2, 1_000, 3);
  assert.equal(limiter.consume("ip:email", 100).allowed, true);
  assert.equal(limiter.consume("ip:email", 200).allowed, true);
  assert.deepEqual(limiter.consume("ip:email", 300), { allowed: false, retryAfterMs: 800 });
  assert.equal(limiter.consume("ip:email", 1_100).allowed, true);
  limiter.clear("ip:email");
  assert.equal(limiter.consume("ip:email", 1_101).allowed, true);
});

test("production MQTT requires TLS and MQTT credentials stay outside the URL", () => {
  const base = { JWT_SECRET: "test-only-secret-with-adequate-length", NODE_ENV: "production", MQTT_USERNAME: "test-user", MQTT_PASSWORD: "test-only-password" };
  assert.equal(envSchema.safeParse({ ...base, MQTT_URL: "mqtt://broker.example:1883" }).success, false);
  assert.equal(envSchema.safeParse({ ...base, MQTT_URL: "mqtts://broker.example:8883" }).success, true);
  assert.equal(envSchema.safeParse({ ...base, MQTT_URL: "mqtts://user:secret@broker.example:8883" }).success, false);
});

test("mTLS certificate and key must be configured together", () => {
  const base = { JWT_SECRET: "test-only-secret-with-adequate-length", MQTT_URL: "" };
  assert.equal(envSchema.safeParse({ ...base, MQTT_CLIENT_CERT_PATH: "/cert" }).success, false);
  assert.equal(envSchema.safeParse({ ...base, MQTT_CLIENT_CERT_PATH: "/cert", MQTT_CLIENT_KEY_PATH: "/key" }).success, true);
});

test("bcrypt bootstrap passwords cannot exceed the algorithm byte limit", () => {
  assert.equal(envSchema.safeParse({ JWT_SECRET: "test-only-secret-with-adequate-length", BOOTSTRAP_ADMIN_PASSWORD: "x".repeat(72) }).success, true);
  assert.equal(envSchema.safeParse({ JWT_SECRET: "test-only-secret-with-adequate-length", BOOTSTRAP_ADMIN_PASSWORD: "x".repeat(73) }).success, false);
});
