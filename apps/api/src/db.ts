import { MongoClient, type Db } from "mongodb";
import { config } from "./config.js";

let client: MongoClient;
let database: Db;
export async function connectDatabase() {
  client = new MongoClient(config.MONGODB_URI, { retryWrites: true, serverSelectionTimeoutMS: 5000 });
  await client.connect();
  database = client.db(config.MONGODB_DATABASE);
  await Promise.all([
    database.collection("stations").createIndex({ stationId: 1 }, { unique: true }),
    database.collection("station_latest_state").createIndex({ stationId: 1 }, { unique: true }),
    database.collection("sensor_readings").createIndex({ stationId: 1, eventId: 1 }, { unique: true }),
    database.collection("sensor_readings").createIndex({ stationId: 1, capturedAt: -1 }),
    database.collection("sensor_readings").createIndex({ capturedAt: -1 }),
    database.collection("ack_outbox").createIndex({ stationId: 1, eventId: 1 }, { unique: true }),
    database.collection("ack_outbox").createIndex({ status: 1, createdAt: 1 }),
    database.collection("station_status_events").createIndex({ stationId: 1, receivedAt: -1 }),
    database.collection("alerts").createIndex({ status: 1, createdAt: -1 }),
    database.collection("alerts").createIndex({ stationId: 1, eventId: 1, ruleId: 1 }, { unique: true, sparse: true }),
    database.collection("alert_rules").createIndex({ name: 1 }, { unique: true }),
    database.collection("users").createIndex({ email: 1 }, { unique: true }),
    database.collection("audit_logs").createIndex({ createdAt: -1 })
  ]);
  return database;
}
export function db() { if (!database) throw new Error("Database is not connected"); return database; }
export function mongoClient() { if (!client) throw new Error("Database is not connected"); return client; }
export async function closeDatabase() { await client?.close(); }
