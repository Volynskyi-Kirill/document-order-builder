import { Pool } from "pg";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import type { Role } from "./order";
const globalDb = globalThis as typeof globalThis & { pool?: Pool };
export const db = (globalDb.pool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  idleTimeoutMillis: 10000,
}));
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const credential = (role: Role) =>
  process.env[role.toUpperCase() + "_PASSWORD_HASH"] || "";
const cookie = "bureau_session";
export async function identity(): Promise<Role | null> {
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;
  const {
    rows: [s],
  } = await db.query(
    "SELECT actor,credential FROM sessions WHERE token=$1 AND expires>now()",
    [digest(token)],
  );
  return s && s.credential === digest(credential(s.actor)) ? s.actor : null;
}
export async function login(role: Role, password: string) {
  const attempts = await db.query(
    "INSERT INTO login_attempts VALUES($1,1,now()) ON CONFLICT(actor) DO UPDATE SET attempts=CASE WHEN login_attempts.since<now()-interval '10 minutes' THEN 1 ELSE login_attempts.attempts+1 END,since=CASE WHEN login_attempts.since<now()-interval '10 minutes' THEN now() ELSE login_attempts.since END RETURNING attempts",
    [role],
  );
  if (attempts.rows[0].attempts > 15) return false;
  const hash = credential(role);
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)) return false;
  const [salt, expected] = hash.split(":");
  const actual = (await promisify(scrypt)(password, salt, 64)) as Buffer;
  if (!timingSafeEqual(actual, Buffer.from(expected, "hex"))) return false;
  await db.query("DELETE FROM login_attempts WHERE actor=$1", [role]);
  const token = randomBytes(32).toString("hex");
  await db.query("DELETE FROM sessions WHERE expires<=now()");
  await db.query(
    "INSERT INTO sessions VALUES($1,$2,$3,now()+interval '30 days')",
    [digest(token), role, digest(hash)],
  );
  (await cookies()).set(cookie, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 2592000,
  });
  return true;
}
export async function logout() {
  const jar = await cookies();
  await db.query("DELETE FROM sessions WHERE token=$1", [
    digest(jar.get(cookie)?.value ?? ""),
  ]);
  jar.delete(cookie);
}
export const draftSecret = (role: Role) =>
  digest("draft-v1" + credential(role));
