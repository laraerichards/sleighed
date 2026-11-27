import "server-only"
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { db, type UserRow } from "./db"

const SESSION_COOKIE = "sleighed_session"
const SESSION_DAYS = 30

// ---------- passwords (scrypt, per-user salt) ----------
export function hashPassword(pw: string) {
  const salt = randomBytes(16)
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`
}

export function verifyPassword(pw: string, stored: string) {
  const [scheme, saltHex, hashHex] = stored.split("$")
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, "hex")
  const actual = scryptSync(pw, Buffer.from(saltHex, "hex"), expected.length, { N: 16384, r: 8, p: 1 })
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== "string" || pw.length < 8) return "Password must be at least 8 characters."
  if (pw.length > 200) return "Password is too long."
  return null
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex")

// ---------- sessions (random token in an httpOnly cookie; only its hash is stored) ----------
export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url")
  const expires = Date.now() + SESSION_DAYS * 86400_000
  db().prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), userId, expires)
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  })
}

export async function endSession() {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token))
  jar.delete(SESSION_COOKIE)
}

/** Sign out every other device (used after a password change). */
export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  db().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(userId, token ? sha256(token) : "")
}

export async function currentUser(): Promise<UserRow | null> {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  if (!token) return null
  const row = db()
    .prepare(
      "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
    )
    .get(sha256(token), Date.now()) as UserRow | undefined
  return row ?? null
}

export class AuthError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

/** For API routes: the signed-in user, or a 401. Never trust a user id sent by the browser. */
export async function requireUser(): Promise<UserRow> {
  const u = await currentUser()
  if (!u) throw new AuthError(401, "Please sign in.")
  return u
}

export const isGuest = (id: string) => id.startsWith("guest-")

/** Only ever sent to the account's own browser (it includes their email). */
export function publicUser(u: UserRow) {
  return { id: u.id, username: u.username, email: u.email ?? null, avatar: u.avatar, guest: isGuest(u.id) }
}

// ---------- emails (sign-in id; never sent to Stream; no emails are ever sent) ----------
export function normalizeEmail(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase()
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return null
  return e
}

export function displayNameProblem(name: string): string | null {
  if (name.length < 1 || !/[\p{L}\p{N}]/u.test(name)) return "Add your name, like Jamie or Grandma."
  if (name.length > 40) return "Keep your name under 40 characters."
  return null
}

/** Turn any "invited by email" rows for this address into normal invites the user can accept. */
export function claimEmailInvites(userId: string, email: string) {
  const d = db()
  const rows = d.prepare("SELECT family_id, invited_by, created_at FROM email_invites WHERE email = ?").all(email) as unknown as {
    family_id: string
    invited_by: string
    created_at: number
  }[]
  for (const r of rows) {
    d.prepare("INSERT OR IGNORE INTO member_invites (family_id, user_id, invited_by, created_at) VALUES (?, ?, ?, ?)").run(
      r.family_id,
      userId,
      r.invited_by,
      r.created_at
    )
  }
  d.prepare("DELETE FROM email_invites WHERE email = ?").run(email)
}

// ---------- brute-force guard (in-memory, per key) ----------
const attempts = new Map<string, { n: number; until: number }>()
export function rateLimit(key: string, max = 8, windowMs = 15 * 60_000) {
  const now = Date.now()
  const a = attempts.get(key)
  if (!a || a.until < now) {
    attempts.set(key, { n: 1, until: now + windowMs })
    return
  }
  a.n++
  if (a.n > max) throw new AuthError(429, "Too many attempts. Wait a few minutes and try again.")
}

/** Wrap a route handler so AuthErrors become clean JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (e) {
      if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status })
      console.error(e)
      return Response.json({ error: (e as Error).message || "Something went wrong" }, { status: 500 })
    }
  }
}
