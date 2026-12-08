import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { RoleSchema, SessionClaimsSchema, createFixedWindowLimiter } from "./auditHelpers.js";
import { config } from "./config.js";
import { db } from "./db.js";

export type Role = z.infer<typeof RoleSchema>;
export type SessionUser = { id: string; email: string; name: string; role: Role };
declare global { namespace Express { interface Request { user?: SessionUser } } }

const bcryptPasswordSchema = z.string().min(1).refine(
  (password) => Buffer.byteLength(password, "utf8") <= 72,
  "Password must be at most 72 UTF-8 bytes.",
);
const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1) });
const activeUserSchema = z.object({ email: z.string().email().max(254), name: z.string().min(1), role: RoleSchema });
const loginAttempts = createFixedWindowLimiter(5, 15 * 60 * 1000);
const loginIpAttempts = createFixedWindowLimiter(60, 15 * 60 * 1000);

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password." });

  const email = parsed.data.email.toLowerCase();
  const ip = req.ip || "unknown";
  const attemptKey = `${ip}:${email}`;
  const accountLimit = loginAttempts.consume(attemptKey);
  const ipLimit = loginIpAttempts.consume(ip);
  if (!accountLimit.allowed || !ipLimit.allowed) {
    const retryAfterMs = Math.max(accountLimit.retryAfterMs, ipLimit.retryAfterMs);
    res.setHeader("Retry-After", String(Math.ceil(retryAfterMs / 1000)));
    return res.status(429).json({ error: "Too many sign-in attempts. Try again later." });
  }

  const user = await db().collection("users").findOne({ email, active: true });
  const passwordBytesMatch = typeof user?.passwordBytes !== "number" || user.passwordBytes === Buffer.byteLength(parsed.data.password, "utf8");
  if (!user || !passwordBytesMatch || !(await bcrypt.compare(parsed.data.password, String(user.passwordHash)))) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }

  const parsedUser = activeUserSchema.safeParse(user);
  if (!parsedUser.success) return res.status(401).json({ error: "Email or password is incorrect." });
  const session: SessionUser = { id: String(user._id), ...parsedUser.data };
  const token = jwt.sign(session, config.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
  loginAttempts.clear(attemptKey);
  await db().collection("audit_logs").insertOne({ actorId: new ObjectId(session.id), actorEmail: session.email, action: "auth.login", createdAt: new Date() });
  return res.json({ token, user: session });
}

/** Verifies token claims and reloads account state so disabled users and changed roles take effect. */
export async function authenticateToken(token: string): Promise<SessionUser | null> {
  let decoded: string | jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return null;
  }

  const claims = SessionClaimsSchema.safeParse(decoded);
  if (!claims.success) return null;

  const user = await db().collection("users").findOne(
    { _id: new ObjectId(claims.data.id), active: true },
    { projection: { email: 1, name: 1, role: 1 } },
  );
  if (!user) return null;
  const current = activeUserSchema.safeParse(user);
  if (!current.success) return null;

  return { id: claims.data.id, ...current.data };
}

export function tokenExpirationTime(token: string): number {
  const decoded = jwt.decode(token);
  return decoded && typeof decoded === "object" && typeof decoded.exp === "number"
    ? decoded.exp * 1000
    : Date.now();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authorization = req.headers.authorization;
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Sign in to continue." });
  try {
    const user = await authenticateToken(token);
    if (!user) return res.status(401).json({ error: "Sign in to continue." });
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function allowRoles(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) =>
    req.user && roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ error: "Your account does not have permission for this action." });
}

export async function bootstrapAdmin() {
  const { BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_PASSWORD: password } = config;
  if (!email || !password) return;
  if (await db().collection("users").findOne({ email: email.toLowerCase() })) return;
  await db().collection("users").insertOne({
    email: email.toLowerCase(), name: "Administrator", role: "admin", active: true,
    passwordHash: await bcrypt.hash(password, 12), passwordBytes: Buffer.byteLength(password, "utf8"), createdAt: new Date(),
  });
  console.info("Bootstrap administrator created from environment configuration.");
}

export async function audit(actor: SessionUser, action: string, targetType: string, targetId: string, details?: Record<string, unknown>) {
  await db().collection("audit_logs").insertOne({ actorId: new ObjectId(actor.id), actorEmail: actor.email, action, targetType, targetId, details, createdAt: new Date() });
}
