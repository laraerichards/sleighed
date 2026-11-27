import { handle, requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { SAMPLE_LIST, assertMember } from "@/lib/guard"
import { familyById, familyMemberIds } from "@/lib/membership"
import { secretAccessFor } from "@/lib/stream-server"

// GET ?listId= — which secret feeds/chats the signed-in user may open right now, plus the family's
// members (for "keep secret from" and @mentions). Polled by the app so changes show up live.
export const GET = handle(async (req: Request) => {
  const user = await requireUser()
  const listId = new URL(req.url).searchParams.get("listId") ?? ""
  if (listId !== SAMPLE_LIST) await assertMember(listId, user.id)
  const ids = familyMemberIds(listId)
  const rows = ids.length
    ? (db()
        .prepare(`SELECT id, username, avatar, email FROM users WHERE id IN (${ids.map(() => "?").join(",")})`)
        .all(...ids) as unknown as { id: string; username: string; avatar: string; email: string | null }[])
    : []
  // Emails are only shown to the family owner (to manage invites and "keep secret from").
  const owner = familyById(listId)?.owner_id === user.id
  const members = ids.map((id) => {
    const r = rows.find((x) => x.id === id)
    return { id, name: r?.username ?? id, avatar: r?.avatar ?? null, ...(owner && r?.email ? { email: r.email } : {}) }
  })
  return Response.json({ ...(await secretAccessFor(listId, user.id)), members })
})
