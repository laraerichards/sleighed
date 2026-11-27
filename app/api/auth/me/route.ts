import { AuthError, currentUser, handle, isGuest, publicUser, requireUser } from "@/lib/auth"
import { slugify } from "@/lib/types"
import { AVATARS, avatarImage } from "@/lib/avatars"
import { db } from "@/lib/db"
import { stream } from "@/lib/stream-server"

// GET — the signed-in user, or { user: null }
export const GET = handle(async () => {
  const u = await currentUser()
  return Response.json({ user: u ? publicUser(u) : null })
})

// PATCH { avatar } or { username } — change your Christmas avatar or your (unique) username.
// Your account id never changes, so families, chats and secrets keep working.
export const PATCH = handle(async (req: Request) => {
  const u = await requireUser()
  const body = (await req.json()) as { avatar?: string; username?: string }
  if (isGuest(u.id)) throw new AuthError(403, "Create an account to change this.")
  if (body.username !== undefined) {
    const name = String(body.username).trim().replace(/\s+/g, " ")
    const key = slugify(name)
    if (name.length < 2 || !key) throw new AuthError(400, "Pick a username with at least 2 letters or numbers.")
    if (name.length > 40) throw new AuthError(400, "Keep it under 40 characters.")
    const taken = db().prepare("SELECT id FROM users WHERE (username_key = ? OR id = ?) AND id != ?").get(key, key, u.id)
    if (taken || key === "sample" || key.startsWith("guest-") || key.startsWith("fam-")) throw new AuthError(409, "That username is taken. Try another.")
    db().prepare("UPDATE users SET username = ?, username_key = ? WHERE id = ?").run(name, key, u.id)
    await stream().updateUsersPartial({ users: [{ id: u.id, set: { name } }] })
    return Response.json({ user: { ...publicUser(u), username: name } })
  }
  const { avatar } = body
  if (!AVATARS.some((a) => a.id === avatar)) throw new AuthError(400, "Pick one of the avatars.")
  db().prepare("UPDATE users SET avatar = ? WHERE id = ?").run(avatar!, u.id)
  await stream().updateUsersPartial({ users: [{ id: u.id, set: { image: avatarImage(avatar), avatar } }] })
  return Response.json({ user: { ...publicUser(u), avatar } })
})
