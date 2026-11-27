import { AuthError, handle, requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { assertOwner } from "@/lib/guard"
import { familyById, isMember } from "@/lib/membership"
import { familyChannelId, giftChannelId, listAll, secretChannelId, secretFeeds, stream } from "@/lib/stream-server"

// DELETE { listId, userId } — the owner removes someone, or a member leaves (userId = themselves).
// They're taken out of the family's feeds, secret feeds and chats.
export const DELETE = handle(async (req: Request) => {
  const me = await requireUser()
  const { listId = "", userId = "" } = (await req.json()) as { listId?: string; userId?: string }
  if (userId !== me.id) assertOwner(listId, me.id)
  if (userId === familyById(listId)?.owner_id) {
    throw new AuthError(400, userId === me.id ? "Owners can't leave their own family. Delete it instead." : "The owner can't be removed.")
  }
  if (!isMember(listId, userId)) throw new AuthError(404, "They're not in this family.")

  db().prepare("DELETE FROM memberships WHERE family_id = ? AND user_id = ?").run(listId, userId)
  const c = stream()
  const remove = { operation: "remove" as const, members: [{ user_id: userId }] }
  for (const g of ["recipients", "deals", "purchased", "checks"]) await c.feeds.feed(g, listId).updateFeedMembers(remove).catch(() => {})
  for (const s of await secretFeeds(listId)) {
    await c.feeds.feed("secret", s.feedId).updateFeedMembers(remove).catch(() => {})
    await c.chat.channel("messaging", secretChannelId(s.feedId)).update({ remove_members: [userId] }).catch(() => {})
  }
  await c.chat.channel("messaging", familyChannelId(listId)).update({ remove_members: [userId] }).catch(() => {})
  for (const { activity } of await listAll(listId, "deal")) {
    await c.chat.channel("messaging", giftChannelId(activity.id)).update({ remove_members: [userId] }).catch(() => {})
  }
  return Response.json({ ok: true })
})
