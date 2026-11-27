import { AuthError, handle, publicUser, rateLimit, startSession, verifyPassword } from "@/lib/auth"
import { db, type UserRow } from "@/lib/db"
import { slugify } from "@/lib/types"

// POST { username, password }
export const POST = handle(async (req: Request) => {
  const { username, password } = (await req.json()) as { username?: string; password?: string }
  const id = slugify(username ?? "")
  rateLimit(`login:${id}`)
  const u = db().prepare("SELECT * FROM users WHERE username_key = ?").get(id) as UserRow | undefined
  // Same message either way so usernames can't be probed.
  if (!u || typeof password !== "string" || !verifyPassword(password, u.pw_hash)) {
    throw new AuthError(401, "That username and password don't match.")
  }
  await startSession(u.id)
  return Response.json({ user: publicUser(u) })
})
