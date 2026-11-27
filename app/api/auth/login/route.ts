import { AuthError, handle, normalizeEmail, publicUser, rateLimit, startSession, verifyPassword } from "@/lib/auth"
import { db, type UserRow } from "@/lib/db"
import { slugify } from "@/lib/types"

// POST { email, password }. Accounts made before email sign-in can still use their old username.
export const POST = handle(async (req: Request) => {
  const body = (await req.json()) as { email?: string; username?: string; password?: string }
  const typed = String(body.email ?? body.username ?? "").trim()
  const email = typed.includes("@") ? normalizeEmail(typed) : null
  const key = email ?? slugify(typed)
  rateLimit(`login:${key}`)
  const u = (
    email
      ? db().prepare("SELECT * FROM users WHERE email = ?").get(email)
      : db().prepare("SELECT * FROM users WHERE username_key = ? AND email IS NULL").get(key)
  ) as UserRow | undefined
  // Same message either way so accounts can't be probed.
  if (!u || typeof body.password !== "string" || !verifyPassword(body.password, u.pw_hash)) {
    throw new AuthError(401, "That email and password don't match.")
  }
  await startSession(u.id)
  return Response.json({ user: publicUser(u) })
})
