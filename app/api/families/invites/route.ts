import { AuthError, handle, isGuest, normalizeEmail, rateLimit, requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { SAMPLE_LIST, assertOwner } from "@/lib/guard"
import { addMember, familyById, isMember } from "@/lib/membership"
import { ensureList } from "@/lib/stream-server"

// GET — families that have invited me (waiting for my yes/no).
export const GET = handle(async () => {
  const me = await requireUser()
  const rows = db()
    .prepare(
      `SELECT f.id, f.name, u.username AS invited_by FROM member_invites i
       JOIN families f ON f.id = i.family_id LEFT JOIN users u ON u.id = i.invited_by
       WHERE i.user_id = ? ORDER BY i.created_at DESC`
    )
    .all(me.id) as unknown as { id: string; name: string; invited_by: string | null }[]
  return Response.json({ invites: rows })
})

// POST { listId, email } — the owner invites someone by email. If they already have an account they
// see the invite next time they open Sleighed; if not, it waits until they sign up with that email.
// Sleighed never sends email, so the owner tells them to sign up. The reply is the same whether or
// not the email has an account, so this can't be used to look people up.
export const POST = handle(async (req: Request) => {
  const me = await requireUser()
  const { listId = "", email: raw = "" } = (await req.json()) as { listId?: string; email?: string }
  if (listId === SAMPLE_LIST) throw new AuthError(403, "The sample family can't take invites.")
  assertOwner(listId, me.id)
  const email = normalizeEmail(raw)
  if (!email) throw new AuthError(400, "That email doesn't look right.")
  if (email === me.email) throw new AuthError(400, "That's you!")
  rateLimit(`invite:${me.id}`, 30, 60 * 60_000)
  const d = db()
  const target = d.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined
  if (target && isMember(listId, target.id)) return Response.json({ invited: email, alreadyIn: true })
  if (target && !isGuest(target.id)) {
    d.prepare("INSERT OR REPLACE INTO member_invites (family_id, user_id, invited_by, created_at) VALUES (?, ?, ?, ?)").run(
      listId,
      target.id,
      me.id,
      Date.now()
    )
  } else {
    d.prepare("INSERT OR REPLACE INTO email_invites (family_id, email, invited_by, created_at) VALUES (?, ?, ?, ?)").run(
      listId,
      email,
      me.id,
      Date.now()
    )
  }
  return Response.json({ invited: email })
})

// PATCH { familyId, accept } — say yes (join) or no to an invite.
export const PATCH = handle(async (req: Request) => {
  const me = await requireUser()
  const { familyId = "", accept } = (await req.json()) as { familyId?: string; accept?: boolean }
  const d = db()
  const inv = d.prepare("SELECT 1 FROM member_invites WHERE family_id = ? AND user_id = ?").get(familyId, me.id)
  if (!inv) throw new AuthError(404, "That invite isn't there any more.")
  d.prepare("DELETE FROM member_invites WHERE family_id = ? AND user_id = ?").run(familyId, me.id)
  if (!accept) return Response.json({ ok: true })
  const fam = familyById(familyId)
  if (!fam) throw new AuthError(404, "That family doesn't exist any more.")
  addMember(familyId, me.id)
  await ensureList(familyId, me.id)
  return Response.json({ joined: { id: fam.id, name: fam.name } })
})
