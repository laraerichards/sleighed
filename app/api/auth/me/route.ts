import { AuthError, claimEmailInvites, currentUser, displayNameProblem, handle, isGuest, normalizeEmail, publicUser, rateLimit, requireUser } from "@/lib/auth"
import { AVATARS, avatarImage } from "@/lib/avatars"
import { db } from "@/lib/db"
import { stream } from "@/lib/stream-server"

// GET — the signed-in user, or { user: null }
export const GET = handle(async () => {
  const u = await currentUser()
  return Response.json({ user: u ? publicUser(u) : null })
})

// PATCH { avatar } | { username } | { email } — change your avatar, the name your family sees, or
// your sign-in email. Your account id never changes, so families, chats and secrets keep working.
export const PATCH = handle(async (req: Request) => {
  const u = await requireUser()
  const body = (await req.json()) as { avatar?: string; username?: string; email?: string }
  if (isGuest(u.id)) throw new AuthError(403, "Create an account to change this.")
  if (body.email !== undefined) {
    const email = normalizeEmail(body.email)
    if (!email) throw new AuthError(400, "That email doesn't look right.")
    rateLimit(`email:${u.id}`, 10, 60 * 60_000)
    if (db().prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").get(email, u.id)) {
      throw new AuthError(409, "Another account already uses that email.")
    }
    db().prepare("UPDATE users SET email = ? WHERE id = ?").run(email, u.id)
    claimEmailInvites(u.id, email)
    return Response.json({ user: { ...publicUser(u), email } })
  }
  if (body.username !== undefined) {
    const name = String(body.username).trim().replace(/\s+/g, " ")
    const err = displayNameProblem(name)
    if (err) throw new AuthError(400, err)
    db().prepare("UPDATE users SET username = ? WHERE id = ?").run(name, u.id)
    await stream().updateUsersPartial({ users: [{ id: u.id, set: { name } }] })
    return Response.json({ user: { ...publicUser(u), username: name } })
  }
  const { avatar } = body
  if (!AVATARS.some((a) => a.id === avatar)) throw new AuthError(400, "Pick one of the avatars.")
  db().prepare("UPDATE users SET avatar = ? WHERE id = ?").run(avatar!, u.id)
  await stream().updateUsersPartial({ users: [{ id: u.id, set: { image: avatarImage(avatar), avatar } }] })
  return Response.json({ user: { ...publicUser(u), avatar } })
})
