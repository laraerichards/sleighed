import { AuthError, handle, hashPassword, passwordProblem, publicUser, rateLimit, startSession } from "@/lib/auth"
import { AVATARS, avatarImage } from "@/lib/avatars"
import { db, type UserRow } from "@/lib/db"
import { stream } from "@/lib/stream-server"
import { slugify } from "@/lib/types"

const RESERVED = new Set(["sample", "admin", "stranger", "sleighed"])

// POST { username, password, avatar }
export const POST = handle(async (req: Request) => {
  const { username, password, avatar } = (await req.json()) as { username?: string; password?: string; avatar?: string }
  const name = (username ?? "").trim()
  const id = slugify(name)
  if (!id || name.length < 2) throw new AuthError(400, "Pick a username with at least 2 letters or numbers.")
  if (RESERVED.has(id)) throw new AuthError(400, "That username is taken. Try another.")
  const pwErr = passwordProblem(password)
  if (pwErr) throw new AuthError(400, pwErr)
  rateLimit(`signup:${req.headers.get("x-forwarded-for") ?? "local"}`, 20, 60 * 60_000)

  const av = AVATARS.some((a) => a.id === avatar) ? avatar! : "santa"
  const d = db()
  if (d.prepare("SELECT 1 FROM users WHERE id = ? OR username_key = ?").get(id, id)) throw new AuthError(409, "That username is taken. Try another.")
  d.prepare("INSERT INTO users (id, username, username_key, pw_hash, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    id,
    name,
    id,
    hashPassword(password!),
    av,
    Date.now()
  )
  await stream().upsertUsers([{ id, name, role: "user", image: avatarImage(av), custom: { avatar: av } }])
  await startSession(id)
  return Response.json({ user: publicUser(d.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow) })
})
