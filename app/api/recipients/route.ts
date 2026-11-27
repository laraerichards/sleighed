import { NextResponse } from "next/server"
import { currentUser, normalizeEmail } from "@/lib/auth"
import { db } from "@/lib/db"
import { isOwner } from "@/lib/membership"
import { ensureList, listAll, stream, syncSecretRecipient } from "@/lib/stream-server"
import { normalizeRecipient, slugify, type Recipient } from "@/lib/types"

/**
 * POST { listId, userId, recipients: Recipient[] } — upserts people on the list (owner only).
 * A person with hidden_from lives in their own members-only secret feed; their deals, purchases
 * and checks move with them, so the hidden people can't read any of it.
 */
export async function POST(req: Request) {
  const me = await currentUser()
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 })
  const { listId, recipients } = (await req.json()) as { listId?: string; recipients?: Recipient[] }
  const userId = me.id
  if (!listId || !Array.isArray(recipients)) {
    return NextResponse.json({ error: "listId and recipients required" }, { status: 400 })
  }
  if (!isOwner(listId, userId)) return NextResponse.json({ error: "Only the family owner can edit people" }, { status: 403 })
  try {
    await ensureList(listId, userId)
    const c = stream()
    const existing = await listAll(listId, "recipient")
    for (const raw of recipients) {
      // "Keep secret from": family members (account ids) and emails of people who haven't joined.
      // An email that already belongs to an account becomes that account's id.
      const hidden = Array.from(new Set((raw.hidden_from ?? []).map(resolveHidden).filter((h): h is string => !!h && h !== listId && h !== userId)))
      const rec: Recipient = { ...normalizeRecipient(raw), id: raw.id || slugify(raw.name), hidden_from: hidden }
      const prev = existing.find((e) => (e.activity.custom as { id?: string })?.id === rec.id)
      const wasSecret = prev?.feed.startsWith("secret:") ?? false
      const isSecret = hidden.length > 0
      const secretFeed = isSecret ? `secret:${await syncSecretRecipient(listId, rec)}` : null
      const target = secretFeed ?? `recipients:${listId}`

      if (prev && wasSecret === isSecret) {
        await c.feeds.updateActivityPartial({ id: prev.activity.id, user_id: listId, set: { custom: rec, text: rec.name } })
        continue
      }
      // New person, or moving between the shared list and a secret feed.
      await c.feeds.addActivity({ type: "recipient", feeds: [target], user_id: listId, text: rec.name, custom: rec as unknown as Record<string, unknown> })
      if (prev) {
        await c.feeds.deleteActivity({ id: prev.activity.id, hard_delete: true })
        await moveRecipientStuff(listId, rec.id, secretFeed)
      }
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error(e)
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

function resolveHidden(entry: string): string | null {
  const v = String(entry ?? "").trim()
  if (!v) return null
  if (v.startsWith("email:") || v.includes("@")) {
    const email = normalizeEmail(v.replace(/^email:/, ""))
    if (!email) return null
    const row = db().prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined
    return row?.id ?? `email:${email}`
  }
  if (db().prepare("SELECT 1 FROM users WHERE id = ?").get(v)) return v
  // Older lists hid people by name; keep matching an account by its old username.
  const k = slugify(v)
  return (db().prepare("SELECT id FROM users WHERE username_key = ?").get(k) as { id: string } | undefined)?.id ?? k
}

/** Re-home a person's deals, purchases and checks when they become (or stop being) secret. */
async function moveRecipientStuff(listId: string, recipientId: string, secretFeed: string | null) {
  const c = stream()
  const homes = { deal: "deals", purchase: "purchased", check: "checks" } as const
  for (const kind of ["deal", "purchase", "check"] as const) {
    for (const { activity, feed } of await listAll(listId, kind)) {
      if ((activity.custom as { recipient_id?: string })?.recipient_id !== recipientId) continue
      const target = secretFeed ?? `${homes[kind]}:${listId}`
      if (feed === target) continue
      const created = await c.feeds.addActivity({
        type: kind,
        feeds: [target],
        user_id: activity.user.id,
        text: activity.text,
        custom: activity.custom,
      })
      // Purchases point back at their deal; keep that link intact.
      if (kind === "deal") await repointPurchases(listId, activity.id, created.activity.id)
      await c.feeds.deleteActivity({ id: activity.id, hard_delete: true })
    }
  }
}

async function repointPurchases(listId: string, oldId: string, newId: string) {
  const c = stream()
  for (const { activity } of await listAll(listId, "purchase")) {
    if ((activity.custom as { deal_activity_id?: string })?.deal_activity_id === oldId) {
      await c.feeds.updateActivityPartial({ id: activity.id, user_id: activity.user.id, set: { "custom.deal_activity_id": newId } })
    }
  }
}

// DELETE ?listId=&activityId=
export async function DELETE(req: Request) {
  const me = await currentUser()
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 })
  const { searchParams } = new URL(req.url)
  const listId = searchParams.get("listId")
  const activityId = searchParams.get("activityId")
  if (!listId || !activityId) return NextResponse.json({ error: "listId, activityId required" }, { status: 400 })
  if (!isOwner(listId, me.id)) return NextResponse.json({ error: "Only the family owner can remove people" }, { status: 403 })
  const { activity } = await stream().feeds.getActivity({ id: activityId })
  if (!(activity.feeds ?? []).some((f) => f === `recipients:${listId}` || f.startsWith(`secret:${listId}--`))) {
    return NextResponse.json({ error: "Not on this list" }, { status: 404 })
  }
  await stream().feeds.deleteActivity({ id: activityId, hard_delete: true })
  return NextResponse.json({ ok: true })
}
