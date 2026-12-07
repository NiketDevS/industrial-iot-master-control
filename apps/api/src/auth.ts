import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { config } from "./config.js";
import { db } from "./db.js";

export type Role = "viewer" | "operator" | "admin";
export type SessionUser = { id: string; email: string; name: string; role: Role };
declare global { namespace Express { interface Request { user?: SessionUser } } }
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password." });
  const user = await db().collection("users").findOne({ email: parsed.data.email.toLowerCase(), active: true });
  if (!user || !(await bcrypt.compare(parsed.data.password, String(user.passwordHash)))) return res.status(401).json({ error: "Email or password is incorrect." });
  const session: SessionUser = { id: String(user._id), email: String(user.email), name: String(user.name), role: user.role as Role };
  const token = jwt.sign(session, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"] });
  await db().collection("audit_logs").insertOne({ actorId: session.id, action: "auth.login", createdAt: new Date() });
  return res.json({ token, user: session });
}
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  try { if (!token) throw new Error("missing"); req.user = jwt.verify(token, config.JWT_SECRET) as SessionUser; return next(); }
  catch { return res.status(401).json({ error: "Sign in to continue." }); }
}
export function allowRoles(...roles: Role[]) { return (req: Request, res: Response, next: NextFunction) => req.user && roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Your account does not have permission for this action." }); }
export async function bootstrapAdmin() {
  const { BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_PASSWORD: password } = config;
  if (!email || !password) return;
  if (await db().collection("users").findOne({ email: email.toLowerCase() })) return;
  await db().collection("users").insertOne({ email: email.toLowerCase(), name: "Administrator", role: "admin", active: true, passwordHash: await bcrypt.hash(password, 12), createdAt: new Date() });
  console.info("Bootstrap administrator created from environment configuration.");
}
export async function audit(actor: SessionUser, action: string, targetType: string, targetId: string, details?: Record<string, unknown>) {
  await db().collection("audit_logs").insertOne({ actorId: new ObjectId(actor.id), actorEmail: actor.email, action, targetType, targetId, details, createdAt: new Date() });
}
