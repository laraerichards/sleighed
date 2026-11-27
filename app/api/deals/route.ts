import { isHiddenFrom } from "@/lib/people"
import { NextResponse } from "next/server"
import { AuthError, currentUser } from "@/lib/auth"
import { assertCanChange, assertMember } from "@/lib/guard"
import { familyMemberIds, isOwner } from "@/lib/membership"
import { listActivities, secretFeeds, stream } from "@/lib/stream-server"
import type { Deal } from "@/lib/types"

type Action = "claim" | "unclaim" | "purchase" | "unpurchase" | "share" | "dismiss"

// POST { action, listId, activityId, pricePaid?, shareTo?, note? } — acts as the signed-in user
// Writes go through the server so family members can update the owner's list feeds.
export async function POST(req: Request) {
  const me = await currentUser()
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 })
  const b = (await req.json()) as {
    action?: Action
    listId?: string
    userId?: string
    activityId?: string
    pricePaid?: number
    shareTo?: string
    note?: string
  }
  const { action, listId, activityId } = b
  const userId = me.id
  if (!action || !listId || !activityId) {
    return NextResponse.json({ error: "action, listId, activityId required" }, { status: 400 })
  }
  try {
    assertCanChange(listId, userId)
    await assertMember(listId, userId)
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
  const c = stream()
  try {
    const { activity } = await c.feeds.getActivity({ id: activityId })
    const deal = activity.custom as unknown as Deal

    // The deal must belong to this list, and secret gifts are off-limits to the people they're hidden from.
    const feeds = activity.feeds ?? []
    const secretFeed = feeds.find((f) => f.startsWith(`secret:${listId}--`))
    if (!secretFeed && !feeds.includes(`deals:${listId}`)) {
      return NextResponse.json({ error: "That deal isn't on this list" }, { status: 404 })
    }
    const secret = secretFeed ? (await secretFeeds(listId)).find((s) => `secret:${s.feedId}` === secretFeed) : undefined
    const hiddenFrom = secret?.hiddenFrom ?? []
    if (isHiddenFrom(hiddenFrom, userId)) return NextResponse.json({ error: "That deal isn't on this list" }, { status: 404 })
    const purchaseFeed = secretFeed ?? `purchased:${listId}`

    switch (action) {
      case "claim":
        await c.feeds.updateActivityPartial({
          id: activityId,
          user_id: listId,
          set: { "custom.status": "claimed", "custom.claimed_by": userId },
        })
        break
      case "unclaim":
        await c.feeds.updateActivityPartial({
          id: activityId,
          user_id: listId,
          set: { "custom.status": "open", "custom.claimed_by": null },
        })
        break
      case "purchase": {
        const pricePaid = typeof b.pricePaid === "number" ? b.pricePaid : deal.price
        await c.feeds.updateActivityPartial({
          id: activityId,
          user_id: listId,
          set: {
            "custom.status": "purchased",
            "custom.purchased_by": userId,
            "custom.price_paid": pricePaid,
          },
        })
        await c.feeds.addActivity({
          type: "purchase",
          feeds: [purchaseFeed],
          user_id: userId,
          text: `${me.username} bought ${deal.title} for ${deal.recipient_name}`,
          custom: { ...deal, status: "purchased", purchased_by: userId, price_paid: pricePaid, deal_activity_id: activityId },
        })
        break
      }
      case "unpurchase": {
        await c.feeds.updateActivityPartial({
          id: activityId,
          user_id: listId,
          set: { "custom.status": "open", "custom.purchased_by": null, "custom.price_paid": null, "custom.claimed_by": null },
        })
        const [group, fid] = purchaseFeed.split(":")
        const buys = await listActivities(group, fid)
        for (const p of buys) {
          if (p.type === "purchase" && (p.custom as { deal_activity_id?: string })?.deal_activity_id === activityId) {
            await c.feeds.deleteActivity({ id: p.id, hard_delete: true })
          }
        }
        break
      }
      case "share": {
        // Only to someone in this family, and never to a person the gift is a secret from.
        const to = String(b.shareTo ?? "")
        if (!to || to === userId || !familyMemberIds(listId).includes(to)) {
          return NextResponse.json({ error: "Pick someone in your family to share with." }, { status: 400 })
        }
        if (isHiddenFrom(hiddenFrom, to)) {
          return NextResponse.json({ error: "This gift is a secret from them, so it can't be shared with them." }, { status: 403 })
        }
        await c.feeds.feed("shared", to).getOrCreate({ user_id: to, data: { visibility: "private" } })
        await c.feeds.addActivity({
          type: "share",
          feeds: [`shared:${to}`],
          user_id: userId,
          text: b.note || `${me.username} thinks you might want to grab this for ${deal.recipient_name}`,
          custom: { ...deal, list_id: listId, deal_activity_id: activityId, shared_by: userId },
        })
        break
      }
      case "dismiss":
        if (!isOwner(listId, userId)) return NextResponse.json({ error: "Only the family owner can remove deals" }, { status: 403 })
        await c.feeds.deleteActivity({ id: activityId, hard_delete: true })
        break
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error(e)
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
