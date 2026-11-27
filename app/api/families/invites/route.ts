import { AuthError, handle, isGuest, requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { SAMPLE_LIST, assertOwner } from "@/lib/guard"
import { addMember, familyById, isMember } from "@/lib/membership"
import { ensureList } from "@/lib/stream-server"
import { slugify } from "@/lib/types"

// GET — families that have invited me by username (waiting for my yes/no).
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

// POST { listId, username } — the owner invites someone who already has an account.
export const POST = handle(async (req: Request) => {
  const me = await requireUser()
  const { listId = "", username = "" } = (await req.json()) as { listId?: string; username?: string }
  if (listId === SAMPLE_LIST) throw new AuthError(403, "The sample family can't take invites.")
  assertOwner(listId, me.id)
  const key = slugify(username)
  const target = db().prepare("SELECT id, username FROM users WHERE username_key = ?").get(key) as
    | { id: string; username: string }
    | undefined
  if (!target || isGuest(target.id)) {
    throw new AuthError(404, `No one goes by "${username.trim()}" yet. Send them the invite link instead.`)
  }
  if (target.id === me.id) throw new AuthError(400, "That's you!")
  if (isMember(listId, target.id)) throw new AuthError(409, `${target.username} is already in the family.`)
  db()
    .prepare("INSERT OR REPLACE INTO member_invites (family_id, user_id, invited_by, created_at) VALUES (?, ?, ?, ?)")
    .run(listId, target.id, me.id, Date.now())
  return Response.json({ invited: target.username })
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
