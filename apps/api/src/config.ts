import "dotenv/config";
import fs from "node:fs";
import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/?replicaSet=rs0"),
  MONGODB_DATABASE: z.string().default("industrial_iot_master"),
  JWT_SECRET: z.string().min(24),
  JWT_EXPIRES_IN: z.string().default("8h"),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().max(254).optional().or(z.literal("")),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().optional().or(z.literal("")).refine(
    (password) => !password || Buffer.byteLength(password, "utf8") <= 72,
    "BOOTSTRAP_ADMIN_PASSWORD must be at most 72 UTF-8 bytes for bcrypt compatibility.",
  ),
  MQTT_URL: z.string().optional(),
  MQTT_USERNAME: z.string().optional(),
  MQTT_PASSWORD: z.string().optional(),
  MQTT_CLIENT_ID: z.string().min(1).default("master-control-ingest"),
  MQTT_PROTOCOL_VERSION: z.preprocess((value) => value === undefined || value === "" ? 4 : Number(value), z.union([z.literal(4), z.literal(5)])),
  MQTT_RECONNECT_MIN_MS: z.coerce.number().int().positive().default(1000),
  MQTT_RECONNECT_MAX_MS: z.coerce.number().int().positive().default(60000),
  MQTT_CA_PATH: z.string().optional(),
  MQTT_CLIENT_CERT_PATH: z.string().optional(),
  MQTT_CLIENT_KEY_PATH: z.string().optional(),
  EXPECTED_REPORTING_INTERVAL_SECONDS: z.coerce.number().positive().default(300),
}).superRefine((env, context) => {
  if (env.MQTT_URL?.trim()) {
    if (!env.MQTT_USERNAME?.trim() || !env.MQTT_PASSWORD) {
      context.addIssue({ code: "custom", path: ["MQTT_USERNAME"], message: "MQTT_USERNAME and MQTT_PASSWORD are required when MQTT_URL is configured." });
    }
    let brokerUrl: URL;
    try {
      brokerUrl = new URL(env.MQTT_URL);
    } catch {
      context.addIssue({ code: "custom", path: ["MQTT_URL"], message: "MQTT_URL must be a valid mqtt:// or mqtts:// URL." });
      return;
    }
    if (brokerUrl.protocol !== "mqtt:" && brokerUrl.protocol !== "mqtts:") {
      context.addIssue({ code: "custom", path: ["MQTT_URL"], message: "MQTT_URL must use mqtt:// or mqtts://." });
    }
    if (brokerUrl.username || brokerUrl.password) {
      context.addIssue({ code: "custom", path: ["MQTT_URL"], message: "Put broker credentials in MQTT_USERNAME and MQTT_PASSWORD, not in MQTT_URL." });
    }
    if (env.NODE_ENV === "production" && brokerUrl.protocol !== "mqtts:") {
      context.addIssue({ code: "custom", path: ["MQTT_URL"], message: "Production MQTT connections require mqtts://." });
    }
  }
  if (Boolean(env.MQTT_CLIENT_CERT_PATH?.trim()) !== Boolean(env.MQTT_CLIENT_KEY_PATH?.trim())) {
    context.addIssue({ code: "custom", path: ["MQTT_CLIENT_CERT_PATH"], message: "Configure the MQTT client certificate and key together." });
  }
});

export const config = envSchema.parse(process.env);
export const mqttTls = {
  ca: config.MQTT_CA_PATH?.trim() ? fs.readFileSync(config.MQTT_CA_PATH.trim()) : undefined,
  cert: config.MQTT_CLIENT_CERT_PATH?.trim() ? fs.readFileSync(config.MQTT_CLIENT_CERT_PATH.trim()) : undefined,
  key: config.MQTT_CLIENT_KEY_PATH?.trim() ? fs.readFileSync(config.MQTT_CLIENT_KEY_PATH.trim()) : undefined,
};
