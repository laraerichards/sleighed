import { randomBytes } from "node:crypto"
import {
  AuthError,
  claimEmailInvites,
  displayNameProblem,
  handle,
  hashPassword,
  normalizeEmail,
  passwordProblem,
  publicUser,
  rateLimit,
  startSession,
} from "@/lib/auth"
import { AVATARS, avatarImage } from "@/lib/avatars"
import { db, type UserRow } from "@/lib/db"
import { stream } from "@/lib/stream-server"

// POST { email, name, password, avatar } — sign in with your email; your family sees your name.
// The account id is random, so emails never end up in Stream (whose user objects other people can read).
export const POST = handle(async (req: Request) => {
  const body = (await req.json()) as { email?: string; name?: string; password?: string; avatar?: string }
  const email = normalizeEmail(body.email)
  if (!email) throw new AuthError(400, "That email doesn't look right.")
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ")
  const nameErr = displayNameProblem(name)
  if (nameErr) throw new AuthError(400, nameErr)
  const pwErr = passwordProblem(body.password)
  if (pwErr) throw new AuthError(400, pwErr)
  rateLimit(`signup:${req.headers.get("x-forwarded-for") ?? "local"}`, 20, 60 * 60_000)

  const av = AVATARS.some((a) => a.id === body.avatar) ? body.avatar! : "santa"
  const d = db()
  if (d.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    throw new AuthError(409, "There's already an account with that email. Try signing in.")
  }
  const id = `u-${randomBytes(6).toString("hex")}`
  d.prepare("INSERT INTO users (id, username, username_key, email, pw_hash, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    id,
    name,
    id,
    email,
    hashPassword(body.password!),
    av,
    Date.now()
  )
  claimEmailInvites(id, email)
  await stream().upsertUsers([{ id, name, role: "user", image: avatarImage(av), custom: { avatar: av } }])
  await startSession(id)
  return Response.json({ user: publicUser(d.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow) })
})
