import bcrypt from "bcryptjs";
import { config } from "../config.js";
import { closeDatabase, connectDatabase, db } from "../db.js";

async function resetBootstrapAdminPassword() {
  const email = config.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = config.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD in .env first.");
  }

  await connectDatabase();
  const users = db().collection("users");
  const existing = await users.findOne({ email });
  if (existing && existing.role !== "admin") {
    throw new Error("The configured email belongs to a non-admin account; no account was changed.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    await users.updateOne({ _id: existing._id }, { $set: { passwordHash, passwordBytes: Buffer.byteLength(password, "utf8"), passwordUpdatedAt: new Date() } });
    console.info("Bootstrap administrator password updated. Sign in with the email and password from .env.");
  } else {
    await users.insertOne({ email, name: "Administrator", role: "admin", active: true, passwordHash, passwordBytes: Buffer.byteLength(password, "utf8"), createdAt: new Date() });
    console.info("Bootstrap administrator created. Sign in with the email and password from .env.");
  }
}

try {
  await resetBootstrapAdminPassword();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Password reset failed.");
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
