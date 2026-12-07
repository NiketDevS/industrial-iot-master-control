import "dotenv/config";
import fs from "node:fs";
import { z } from "zod";

const envSchema = z.object({ NODE_ENV: z.string().default("development"), API_PORT: z.coerce.number().default(4100), WEB_ORIGIN: z.string().default("http://localhost:5173"), MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017"), MONGODB_DATABASE: z.string().default("industrial_iot_master"), JWT_SECRET: z.string().min(24), JWT_EXPIRES_IN: z.string().default("8h"), BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional().or(z.literal("")), BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12).optional().or(z.literal("")), MQTT_URL: z.string().optional(), MQTT_USERNAME: z.string().optional(), MQTT_PASSWORD: z.string().optional(), MQTT_CLIENT_ID: z.string().default("master-control-ingest"), MQTT_PROTOCOL_VERSION: z.preprocess((value) => value === undefined || value === "" ? 4 : Number(value), z.union([z.literal(4), z.literal(5)])), MQTT_RECONNECT_MIN_MS: z.coerce.number().int().positive().default(1000), MQTT_RECONNECT_MAX_MS: z.coerce.number().int().positive().default(60000), EXPECTED_REPORTING_INTERVAL_SECONDS: z.coerce.number().positive().default(300) });
export const config = envSchema.parse(process.env);
export const mqttTls = {
  ca: process.env.MQTT_CA_PATH?.trim() ? fs.readFileSync(process.env.MQTT_CA_PATH.trim()) : undefined,
  cert: process.env.MQTT_CLIENT_CERT_PATH?.trim() ? fs.readFileSync(process.env.MQTT_CLIENT_CERT_PATH.trim()) : undefined,
  key: process.env.MQTT_CLIENT_KEY_PATH?.trim() ? fs.readFileSync(process.env.MQTT_CLIENT_KEY_PATH.trim()) : undefined,
};
