import { AuthError, handle, requireUser } from "@/lib/auth"
import { assertCanChange, assertMember } from "@/lib/guard"
import { isHiddenFrom } from "@/lib/people"
import { addDeal, feedFor, getRecipients, secretFeeds, stream } from "@/lib/stream-server"
import { giftSearchUrl, isWebLink, type Deal } from "@/lib/types"

/**
 * POST { listId, recipientId, title, store?, price?, url?, note?, purchased? }
 * Any family member can add a gift the deal finder didn't find: an idea to share, or something
 * they already bought (which goes straight to Purchased and counts against the budget).
 */
export const POST = handle(async (req: Request) => {
  const me = await requireUser()
  const b = (await req.json()) as {
    listId?: string
    recipientId?: string
    title?: string
    store?: string
    price?: number | string | null
    url?: string
    note?: string
    purchased?: boolean
  }
  const listId = b.listId ?? ""
  assertCanChange(listId, me.id)
  await assertMember(listId, me.id)

  const title = String(b.title ?? "").trim().slice(0, 200)
  if (title.length < 2) throw new AuthError(400, "What's the gift? Give it a name.")
  const r = (await getRecipients(listId)).find((x) => x.id === b.recipientId)
  if (!r) throw new AuthError(404, "Pick who the gift is for.")
  // Secret people (and their gifts) are off-limits to the people they're hidden from.
  const secret = (await secretFeeds(listId)).find((s) => s.recipientId === r.id)
  if (secret && isHiddenFrom(secret.hiddenFrom, me.id)) throw new AuthError(404, "Pick who the gift is for.")

  const priceNum = b.price === "" || b.price == null ? null : Number(String(b.price).replace(/[^0-9.]/g, ""))
  const price = priceNum != null && Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum * 100) / 100 : null
  const url = String(b.url ?? "").trim()
  const purchased = !!b.purchased
  const today = new Date().toISOString().slice(0, 10)

  const deal: Deal & { added_by: string; added_by_name: string } = {
    recipient_id: r.id,
    recipient_name: r.name,
    title,
    retailer: String(b.store ?? "").trim().slice(0, 80) || "Any store",
    url: isWebLink(url) ? url : giftSearchUrl(title),
    image_url: null,
    category: "Added by family",
    price,
    original_price: null,
    discount_pct: null,
    price_evidence: "manual",
    evidence_note: "",
    evidence_url: null,
    coupon: null,
    delivery: "",
    arrives_by_christmas: "unknown",
    why: String(b.note ?? "").trim().slice(0, 600),
    gift_score: 0,
    safety_note: null,
    checked_at: today,
    status: purchased ? "purchased" : "open",
    claimed_by: null,
    purchased_by: purchased ? me.id : null,
    price_paid: purchased ? price : null,
    added_by: me.id,
    added_by_name: me.username,
  }
  const created = await addDeal(listId, deal)
  if (purchased) {
    await stream().feeds.addActivity({
      type: "purchase",
      feeds: [await feedFor(listId, r.id, "purchase")],
      user_id: me.id,
      text: `${me.username} bought ${title} for ${r.name}`,
      custom: { ...deal, deal_activity_id: created.activity.id },
    })
  }
  return Response.json({ ok: true, deal: created.activity })
})
