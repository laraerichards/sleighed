import { AuthError, isGuest, endOtherSessions, handle, hashPassword, passwordProblem, rateLimit, requireUser, verifyPassword } from "@/lib/auth"
import { db } from "@/lib/db"

// POST { current, next } — change your password; signs out your other devices.
export const POST = handle(async (req: Request) => {
  const u = await requireUser()
  if (isGuest(u.id)) throw new AuthError(403, "Guests don't have a password. Create an account instead.")
  const { current, next } = (await req.json()) as { current?: string; next?: string }
  rateLimit(`password:${u.id}`)
  if (typeof current !== "string" || !verifyPassword(current, u.pw_hash)) throw new AuthError(400, "Your current password isn't right.")
  const err = passwordProblem(next)
  if (err) throw new AuthError(400, err)
  if (next === current) throw new AuthError(400, "Pick a password you haven't used here.")
  db().prepare("UPDATE users SET pw_hash = ? WHERE id = ?").run(hashPassword(next!), u.id)
  await endOtherSessions(u.id)
  return Response.json({ ok: true })
})
