import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { config } from "./config.js";
import { connectDatabase, closeDatabase, db } from "./db.js";
import { allowRoles, audit, authenticateToken, bootstrapAdmin, login, requireAuth, tokenExpirationTime } from "./auth.js";
import { ingestionState, startIngestion } from "./ingestion.js";
import { StationIdSchema } from "@master/edge-contracts";
import { AlertRuleInputSchema, escapeRegexLiteral, isDuplicateKeyError } from "./auditHelpers.js";

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.get("/api/health", (_req, res) => res.json({ status: "ok", database: "connected", mqtt: ingestionState(), time: new Date().toISOString() }));
app.post("/api/auth/login", (req, res, next) => { void login(req, res).catch(next); });
app.get("/api/auth/me", requireAuth, (req, res) => res.json({ user: req.user }));
app.get("/api/fleet", requireAuth, async (_req, res, next) => {
  try {
    const stations = await db().collection("stations").aggregate([
      { $lookup: { from: "station_latest_state", localField: "stationId", foreignField: "stationId", as: "latest" } },
      { $unwind: { path: "$latest", preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, stationId: 1, name: 1, site: 1, active: 1, location: 1, lastStatusReceivedAt: 1, operationalState: 1, serialState: 1, edgeAppVersion: 1, edgeLastReadingAt: 1, latestStatus: 1, lastTelemetryAt: "$latest.capturedAt", readings: "$latest.readings", dataFreshness: { $cond: [{ $eq: [{ $ifNull: ["$latest.capturedAt", null] }, null] }, "no-data", { $cond: [{ $gte: ["$latest.capturedAt", new Date(Date.now() - config.EXPECTED_REPORTING_INTERVAL_SECONDS * 1000)] }, "fresh", "stale"] }] } } },
      { $sort: { name: 1 } }, { $limit: 500 }
    ]).toArray();
    const online = stations.filter((station) => station.operationalState === "Online").length;
    return res.json({ stations, summary: { total: stations.length, online, attention: stations.filter((s) => s.dataFreshness === "stale" || s.dataFreshness === "no-data").length } });
  } catch (error) { next(error); }
});
app.get("/api/stations", requireAuth, async (req, res, next) => {
  try {
    const query = z.object({ q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).parse(req.query);
    const search = query.q ? escapeRegexLiteral(query.q) : undefined;
    const filter = search ? { $or: [{ stationId: { $regex: search, $options: "i" } }, { name: { $regex: search, $options: "i" } }, { site: { $regex: search, $options: "i" } }] } : {};
    const [items, total] = await Promise.all([db().collection("stations").find(filter).project({ _id: 0 }).sort({ name: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).toArray(), db().collection("stations").countDocuments(filter)]);
    return res.json({ items, page: query.page, limit: query.limit, total });
  } catch (error) { next(error); }
});
app.post("/api/stations", requireAuth, allowRoles("admin"), async (req, res, next) => {
  try {
    const input = z.object({ stationId: StationIdSchema, name: z.string().trim().min(2).max(100), site: z.string().trim().min(1).max(120), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(), timezone: z.string().max(80).default("UTC") }).refine((v) => (v.latitude === undefined) === (v.longitude === undefined), "Provide both coordinates or neither.").parse(req.body);
    const { latitude, longitude, ...station } = input;
    await db().collection("stations").insertOne({ ...station, ...(latitude !== undefined && longitude !== undefined ? { location: { latitude, longitude } } : {}), active: true, createdAt: new Date(), createdBy: new ObjectId(req.user!.id) });
    await audit(req.user!, "station.created", "station", input.stationId);
    return res.status(201).json({ station: input });
  } catch (error) { next(error); }
});
app.get("/api/stations/:stationId/readings", requireAuth, async (req, res, next) => {
  try {
    const stationId = StationIdSchema.parse(req.params.stationId);
    const query = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query);
    if (query.from && query.to && query.from > query.to) return res.status(400).json({ error: "The start time must be before the end time." });
    const capturedAt = { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) };
    const items = await db().collection("sensor_readings").find({ stationId, ...(Object.keys(capturedAt).length ? { capturedAt } : {}) }).project({ _id: 0 }).sort({ capturedAt: -1, sequence: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).toArray();
    return res.json({ items, page: query.page, limit: query.limit });
  } catch (error) { next(error); }
});
app.get("/api/alerts", requireAuth, async (req, res, next) => {
  try { const status = typeof req.query.status === "string" ? req.query.status : undefined; const docs = await db().collection("alerts").find(status ? { status } : {}).sort({ createdAt: -1 }).limit(100).toArray(); const items = docs.map(({ _id, ...doc }) => ({ ...doc, _id: String(_id) })); return res.json({ items }); } catch (error) { next(error); }
});
app.get("/api/alert-rules", requireAuth, async (_req, res, next) => {
  try { const items = await db().collection("alert_rules").find().sort({ name: 1 }).toArray(); return res.json({ items }); } catch (error) { next(error); }
});
app.post("/api/alert-rules", requireAuth, allowRoles("admin"), async (req, res, next) => {
  try { const rule = AlertRuleInputSchema.parse(req.body); const result = await db().collection("alert_rules").insertOne({ ...rule, active: true, createdBy: req.user!.id, createdAt: new Date(), cooldownSeconds: 300 }); await audit(req.user!, "alert-rule.created", "alert-rule", String(result.insertedId)); return res.status(201).json({ rule: { ...rule, _id: result.insertedId } }); } catch (error) { next(error); }
});
app.get("/api/admin/users", requireAuth, allowRoles("admin"), async (req, res, next) => {
  try { const page = Math.max(1, Number(req.query.page) || 1); const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50)); const items = await db().collection("users").find().project({ _id: 1, email: 1, name: 1, role: 1, active: 1, createdAt: 1 }).sort({ email: 1 }).skip((page - 1) * limit).limit(limit).toArray(); return res.json({ items, page, limit }); } catch (error) { next(error); }
});
app.post("/api/admin/users", requireAuth, allowRoles("admin"), async (req, res, next) => {
  try { const input = z.object({ email: z.string().email().max(254), name: z.string().trim().min(1).max(100), password: z.string().min(12).refine((password) => Buffer.byteLength(password, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes."), role: z.enum(["viewer", "operator", "admin"]) }).parse(req.body); const { default: bcrypt } = await import("bcryptjs"); const result = await db().collection("users").insertOne({ email: input.email.toLowerCase(), name: input.name, passwordHash: await bcrypt.hash(input.password, 12), passwordBytes: Buffer.byteLength(input.password, "utf8"), role: input.role, active: true, createdAt: new Date() }); await audit(req.user!, "user.created", "user", String(result.insertedId), { role: input.role }); return res.status(201).json({ id: String(result.insertedId), email: input.email, name: input.name, role: input.role }); } catch (error) { next(error); }
});
app.get("/api/admin/audit", requireAuth, allowRoles("admin"), async (req, res, next) => {
  try { const page = Math.max(1, Number(req.query.page) || 1); const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50)); const items = await db().collection("audit_logs").find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(); return res.json({ items, page, limit }); } catch (error) { next(error); }
});
app.get("/api/analytics/overview", requireAuth, async (req, res, next) => {
  try {
    const range = z.enum(["24h", "7d", "30d"]).default("24h").parse(req.query.range);
    const start = new Date(Date.now() - ({ "24h": 86400000, "7d": 604800000, "30d": 2592000000 } as const)[range]);
    const buckets = await db().collection("sensor_readings").aggregate([{ $match: { capturedAt: { $gte: start } } }, { $group: { _id: { $dateTrunc: { date: "$capturedAt", unit: range === "24h" ? "hour" : "day" } }, gas: { $avg: "$readings.gas" }, temperature: { $avg: "$readings.temperature" }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 1000 }]).toArray();
    return res.json({ range, start, buckets });
  } catch (error) { next(error); }
});
app.patch("/api/alerts/:id", requireAuth, allowRoles("operator", "admin"), async (req, res, next) => {
  try {
    const input = z.object({ status: z.enum(["acknowledged", "resolved"]), note: z.string().trim().max(2000).optional() }).parse(req.body);
    const alertId = z.string().regex(/^[a-fA-F0-9]{24}$/).parse(req.params.id);
    const id = new ObjectId(alertId);
    const update = await db().collection("alerts").updateOne(
      { _id: id },
      { $set: { status: input.status, updatedAt: new Date(), updatedBy: req.user!.id }, ...(input.note ? { $push: { notes: { $each: [{ userId: req.user!.id, body: input.note, createdAt: new Date() }] } } } : {}) } as never,
    );
    if (update.matchedCount === 0) return res.status(404).json({ error: "Alert not found." });
    await audit(req.user!, `alert.${input.status}`, "alert", String(id));
    return res.json({ ok: true });
  } catch (error) { next(error); }
});
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const invalid = error instanceof z.ZodError;
  const duplicate = isDuplicateKeyError(error);
  if (duplicate) console.warn("Request rejected because a unique record already exists.");
  else if (!invalid) console.error("API request failed", error instanceof Error ? error.name : "UnknownError");
  const message = invalid ? "Request parameters are invalid." : duplicate ? "A record with the same unique value already exists." : "The request could not be completed.";
  res.status(invalid ? 400 : duplicate ? 409 : 500).json({ error: message });
});

await connectDatabase();
await bootstrapAdmin();
const server = createServer(app);
const io = new Server(server, {
  cors: { origin: config.WEB_ORIGIN },
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    callback(null, !origin || origin === config.WEB_ORIGIN);
  },
});
io.use((socket, next) => { void (async () => { try { const token = typeof socket.handshake.auth.token === "string" ? socket.handshake.auth.token : ""; const user = token ? await authenticateToken(token) : null; if (!user) throw new Error("unauthorized"); socket.data.user = user; socket.data.sessionExpiresAt = tokenExpirationTime(token); next(); } catch { next(new Error("Unauthorized")); } })(); });
io.on("connection", (socket) => {
  socket.join("fleet");
  socket.join(`user:${socket.data.user.id}`);
  const expiresIn = Math.max(1, socket.data.sessionExpiresAt - Date.now());
  const sessionTimer = setTimeout(() => socket.disconnect(true), Math.min(expiresIn, 2_147_483_647));
  sessionTimer.unref();
  socket.on("disconnect", () => clearTimeout(sessionTimer));
});
const userChanges = db().collection("users").watch([], { fullDocument: "updateLookup" });
userChanges.on("change", (change) => {
  if (change.operationType === "update" || change.operationType === "replace" || change.operationType === "delete") {
    io.in(`user:${String(change.documentKey._id)}`).disconnectSockets(true);
  }
});
const telemetryChanges = db().collection("sensor_readings").watch([], { fullDocument: "default" });
telemetryChanges.on("change", () => io.to("fleet").emit("fleet:updated", { observedAt: new Date().toISOString() }));
let shuttingDown = false;
telemetryChanges.on("error", (error) => { if (!shuttingDown) console.error("Telemetry change stream unavailable; clients will rely on polling.", error.message); });
userChanges.on("error", (error) => { if (!shuttingDown) console.error("User change stream unavailable; account changes may not revoke live sockets immediately.", error.message); });
const alertChanges = db().collection("alerts").watch([], { fullDocument: "default" });
alertChanges.on("change", () => io.to("fleet").emit("alerts:updated", { observedAt: new Date().toISOString() }));
alertChanges.on("error", (error) => { if (!shuttingDown) console.error("Alert change stream unavailable; clients will rely on polling.", error.message); });
const mqttClient = startIngestion();
let shutdownTask: Promise<void> | undefined;
function shutdown() {
  if (shutdownTask) return shutdownTask;
  shuttingDown = true;
  shutdownTask = (async () => {
    await new Promise<void>((resolve) => io.close(() => resolve()));
    if (mqttClient) await new Promise<void>((resolve) => mqttClient.end(true, {}, () => resolve()));
    await Promise.allSettled([telemetryChanges.close(), alertChanges.close(), userChanges.close()]);
    await closeDatabase();
  })();
  return shutdownTask;
}
server.on("error", (error) => {
  console.error("Master Control HTTP server failed", error.message);
  void shutdown().then(() => process.exit(1)).catch(() => process.exit(1));
});
server.listen(config.API_PORT, () => console.info(`Master Control API listening on ${config.API_PORT}`));
function handleShutdown(signal: string) {
  void shutdown().then(() => process.exit(0)).catch((error: unknown) => { console.error(`Shutdown after ${signal} failed`, error); process.exit(1); });
}
process.on("SIGINT", () => handleShutdown("SIGINT"));
process.on("SIGTERM", () => handleShutdown("SIGTERM"));
