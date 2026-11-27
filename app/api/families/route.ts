import { AuthError, handle, isGuest, requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { SAMPLE_LIST, assertOwner } from "@/lib/guard"
import { familyById, familyMemberIds } from "@/lib/membership"
import {
  ensureFamilyChannel,
  ensureList,
  familyChannelId,
  giftChannelId,
  listActivities,
  listAll,
  secretChannelId,
  secretFeeds,
  stream,
} from "@/lib/stream-server"
import { slugify } from "@/lib/types"

function cleanName(raw: unknown) {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : ""
  const key = slugify(name)
  if (name.length < 2 || !key) throw new AuthError(400, "Give your family a name with at least 2 letters.")
  if (name.length > 50) throw new AuthError(400, "Keep the family name under 50 characters.")
  return { name, key }
}

function assertNameFree(key: string, exceptId?: string) {
  const taken = db().prepare("SELECT id FROM families WHERE name_key = ?").get(key) as { id: string } | undefined
  if (taken && taken.id !== exceptId) throw new AuthError(409, "That family name is taken. Try adding a twist, like a city or year.")
}

// POST { name } — start a new family. You become its owner.
export const POST = handle(async (req: Request) => {
  const user = await requireUser()
  if (isGuest(user.id)) throw new AuthError(403, "Create an account to start a family.")
  const { name, key } = cleanName(((await req.json()) as { name?: string }).name)
  assertNameFree(key)
  // Family ids are namespaced so they can never collide with a username.
  let id = `fam-${key}`.slice(0, 60)
  for (let n = 2; familyById(id); n++) id = `fam-${key}-${n}`.slice(0, 60)

  const now = Date.now()
  const d = db()
  d.exec("BEGIN")
  try {
    d.prepare("INSERT INTO families (id, name, name_key, owner_id, created_at) VALUES (?, ?, ?, ?, ?)").run(id, name, key, user.id, now)
    d.prepare("INSERT INTO memberships (family_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)").run(id, user.id, now)
    d.exec("COMMIT")
  } catch (e) {
    d.exec("ROLLBACK")
    throw e
  }
  // The family is also a Stream user: it owns the family's feeds, so no single person's account does.
  await stream().upsertUsers([{ id, name, role: "user", custom: { family: true } }])
  await ensureList(id, user.id)
  await ensureFamilyChannel(id, [user.id])
  return Response.json({ family: { id, name } })
})

// PATCH { listId, name } — rename your family (owner only). Names stay unique.
export const PATCH = handle(async (req: Request) => {
  const user = await requireUser()
  const body = (await req.json()) as { listId?: string; name?: string }
  const listId = body.listId ?? ""
  assertOwner(listId, user.id)
  const { name, key } = cleanName(body.name)
  assertNameFree(key, listId)
  db().prepare("UPDATE families SET name = ?, name_key = ? WHERE id = ?").run(name, key, listId)
  // Legacy families share their id with the owner's user, so only rename pure family users in Stream.
  if (listId.startsWith("fam-")) await stream().updateUsersPartial({ users: [{ id: listId, set: { name } }] })
  return Response.json({ family: { id: listId, name } })
})

// GET ?listId= — what deleting this family would remove (shown in the "Are you sure?" box).
export const GET = handle(async (req: Request) => {
  const user = await requireUser()
  const listId = new URL(req.url).searchParams.get("listId") ?? ""
  assertOwner(listId, user.id)
  const people = await listAll(listId, "recipient")
  const deals = await listAll(listId, "deal")
  const purchases = await listAll(listId, "purchase")
  return Response.json({
    people: people.length,
    deals: deals.length,
    purchases: purchases.length,
    members: familyMemberIds(listId).length,
  })
})

// DELETE { listId, confirmName } — permanently delete a family. Owner only, and the exact family
// name must be typed to confirm. Removes its feeds, secret feeds, gift chats, members and invites.
export const DELETE = handle(async (req: Request) => {
  const user = await requireUser()
  const { listId = "", confirmName = "" } = (await req.json()) as { listId?: string; confirmName?: string }
  if (listId === SAMPLE_LIST) throw new AuthError(403, "The sample family can't be deleted.")
  assertOwner(listId, user.id)
  const fam = familyById(listId)!
  if (confirmName.trim().toLowerCase() !== fam.name.trim().toLowerCase()) {
    throw new AuthError(400, `Type "${fam.name}" exactly to confirm.`)
  }
  const c = stream()
  // Gift chats are keyed by deal id, so collect every deal first (shared list + secret feeds).
  const deals = await listAll(listId, "deal")
  for (const { activity } of deals) {
    await c.chat.channel("messaging", giftChannelId(activity.id)).delete({ hard_delete: true }).catch(() => {})
  }
  for (const s of await secretFeeds(listId)) {
    for (const a of await listActivities("secret", s.feedId)) await c.feeds.deleteActivity({ id: a.id, hard_delete: true }).catch(() => {})
    await c.feeds.deleteFeed({ feed_group_id: "secret", feed_id: s.feedId, hard_delete: true }).catch(() => {})
    await c.chat.channel("messaging", secretChannelId(s.feedId)).delete({ hard_delete: true }).catch(() => {})
  }
  for (const g of ["recipients", "deals", "purchased", "checks"]) {
    for (const a of await listActivities(g, listId).catch(() => [])) await c.feeds.deleteActivity({ id: a.id, hard_delete: true }).catch(() => {})
    await c.feeds.deleteFeed({ feed_group_id: g, feed_id: listId, hard_delete: true }).catch(() => {})
  }
  await c.chat.channel("messaging", familyChannelId(listId)).delete({ hard_delete: true }).catch(() => {})
  const d = db()
  d.prepare("DELETE FROM member_invites WHERE family_id = ?").run(listId)
  d.prepare("DELETE FROM invites WHERE list_id = ?").run(listId)
  d.prepare("DELETE FROM memberships WHERE family_id = ?").run(listId)
  d.prepare("DELETE FROM families WHERE id = ?").run(listId)
  if (listId.startsWith("fam-")) await c.deleteUsers({ user_ids: [listId], user: "hard" }).catch(() => {})
  return Response.json({ deleted: fam.name })
})
