// Shared shapes for Sleighed. Stored as `custom` data on Stream Feeds activities.

/** "manual" = a gift a family member added themselves (not from the deal finder). */
export type PriceEvidence = "verified_history" | "advertised" | "estimated" | "good_value" | "manual"

/** How a list counts progress: dollars per person, number of gifts per person, or both. */
export type TrackMode = "budget" | "count" | "both"
export const TRACK_MODES: TrackMode[] = ["budget", "count", "both"]
export const tracksBudget = (m: TrackMode) => m !== "count"
export const tracksGifts = (m: TrackMode) => m !== "budget"

/** Relationship dropdown. Anything else is stored as free text via "Other…". */
export const RELATIONSHIPS = [
  "Mom",
  "Dad",
  "Stepmom",
  "Stepdad",
  "Husband",
  "Wife",
  "Partner",
  "Brother",
  "Sister",
  "Son",
  "Daughter",
  "Nephew",
  "Niece",
  "Grandma",
  "Grandpa",
  "Aunt",
  "Uncle",
  "Cousin",
  "Mother-in-law",
  "Father-in-law",
  "Brother-in-law",
  "Sister-in-law",
  "Couple (shared gift)",
  "Friend",
  "Coworker",
] as const

/** Defaults for a new person: $100 budget, 3 gifts. Both adjustable in the wizard and Settings. */
export const DEFAULT_BUDGET = 100
export const DEFAULT_GIFTS = 3

/** Gift target: the explicit number, else the top of a free-text count like "3-4" → 4, else 3. */
export function giftTarget(r: Pick<Recipient, "gift_target" | "gift_count">) {
  if (r.gift_target && r.gift_target > 0) return r.gift_target
  const nums = (r.gift_count ?? "").match(/\d+/g)?.map(Number) ?? []
  return nums.length ? Math.max(...nums) : 0 // 0 = no gift count set (it's optional)
}

export type DealStatus = "open" | "claimed" | "purchased"

export interface Recipient {
  id: string
  name: string
  relationship?: string
  occasion?: string
  budget: number
  /** Number of gifts to buy (used when the list tracks by gift count). */
  gift_target?: number
  gift_count?: string
  interests: string
  gift_ideas?: string
  avoid?: string
  stores: string[]
  price_min?: number
  price_max?: number
  safety?: string
  /** User ids (slugified names) who must never see this person's gifts — e.g. ["husband"]. */
  hidden_from?: string[]
}

export interface Deal {
  recipient_id: string
  recipient_name: string
  title: string
  retailer: string
  url: string
  image_url?: string | null
  category: string
  price: number | null
  original_price: number | null
  discount_pct: number | null
  price_evidence: PriceEvidence
  evidence_note: string
  evidence_url?: string | null
  coupon?: string | null
  delivery: string
  arrives_by_christmas: string
  why: string
  gift_score: number
  safety_note?: string | null
  checked_at: string
  // Grinch Index inputs: typical = recent median selling price from a price-history source.
  typical_price?: number | null
  lowest_recent_price?: number | null
  /** Up to three stores selling it, cheapest first (newer checks only). */
  where_to_buy?: { store: string; price: number | null; url: string | null; note: string | null }[] | null
  /** Just found (sample family's pretend Jingle, or gifts added in this tab): shows a "New" sticker. */
  is_new?: boolean
  status: DealStatus
  claimed_by?: string | null
  purchased_by?: string | null
  price_paid?: number | null
}

export const STORE_OPTIONS = [
  "Amazon",
  "Target",
  "Walmart",
  "Best Buy",
  "Costco",
  "Etsy",
  "Nordstrom",
  "Nordstrom Rack",
  "REI",
  "LEGO",
  "Pokemon Center",
  "Uncommon Goods",
  "Williams Sonoma",
  "Sur La Table",
  "Home Depot",
  "Lowe's",
  "Kohl's",
  "Macy's",
  "Anthropologie",
  "BAGGU",
  "Boot Barn",
  "Michaels",
  "Blick Art",
  "Fanatics",
  "Lululemon",
  "Sephora",
  "Experiences (Fever, local)",
] as const

export const CATEGORIES = [
  "Tools & Gadgets",
  "Experiences",
  "Personalized",
  "Food & Drink",
  "Fashion & Accessories",
  "Fitness",
  "Home & Kitchen",
  "Toys & Games",
  "Books",
  "Art Supplies",
  "Jewelry",
  "Travel",
  "Gift Card",
] as const

export const EVIDENCE_LABEL: Record<PriceEvidence, string> = {
  verified_history: "Verified low",
  advertised: "Retailer sale",
  estimated: "Estimated",
  good_value: "Good value",
  manual: "Added by family",
}

export type GrinchVerdict = "genuine" | "fair" | "inflated" | "unverified"

/**
 * The Grinch Index: compare today's price with the typical (median) selling price,
 * not the retailer's "was" price. A deal is "inflated" when the advertised discount
 * is much bigger than the real one.
 */
export function grinchIndex(d: Pick<Deal, "price" | "original_price" | "discount_pct" | "typical_price" | "lowest_recent_price" | "price_evidence">) {
  const advertised =
    d.discount_pct ?? (d.price != null && d.original_price ? Math.round((1 - d.price / d.original_price) * 100) : null)
  if (d.price == null || !d.typical_price) {
    return {
      verdict: (d.price_evidence === "verified_history" ? "genuine" : d.price_evidence === "good_value" ? "fair" : "unverified") as GrinchVerdict,
      advertised,
      trueDiscount: null as number | null,
      nearLow: false,
    }
  }
  const trueDiscount = Math.round((1 - d.price / d.typical_price) * 1000) / 10
  const nearLow = d.lowest_recent_price != null && d.price <= d.lowest_recent_price * 1.05
  let verdict: GrinchVerdict = "fair"
  if (trueDiscount >= 15 || nearLow) verdict = "genuine"
  if (advertised != null && advertised - trueDiscount >= 20 && trueDiscount < 10) verdict = "inflated"
  return { verdict, advertised, trueDiscount, nearLow }
}

export const GRINCH_LABEL: Record<GrinchVerdict, string> = {
  genuine: "Real deal",
  fair: "Fair price",
  inflated: "Grinch alert",
  unverified: "Unverified",
}

// Feed ids. A "list" is one household's shopping list, keyed by the owner's user id.
export const FEEDS = {
  recipients: (listId: string) => ["recipients", listId] as const,
  deals: (listId: string) => ["deals", listId] as const,
  purchased: (listId: string) => ["purchased", listId] as const,
  checks: (listId: string) => ["checks", listId] as const,
  shared: (userId: string) => ["shared", userId] as const,
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
}

/** Stream stores empty lists as null, so fill in the array fields a Recipient must always have. */
export function normalizeRecipient(raw: unknown): Recipient {
  const r = (raw ?? {}) as Partial<Recipient>
  return {
    ...(r as Recipient),
    name: r.name ?? "",
    interests: r.interests ?? "",
    stores: Array.isArray(r.stores) ? r.stores : [],
    hidden_from: Array.isArray(r.hidden_from) ? r.hidden_from : [],
  }
}

/** A real web link (http/https), as opposed to a blank or made-up value. */
export function isWebLink(u: unknown): u is string {
  if (typeof u !== "string" || !u.trim()) return false
  try {
    const p = new URL(u.trim()).protocol
    return p === "https:" || p === "http:"
  } catch {
    return false
  }
}

/** A shopping search for a gift, used when the agent found the item but not a working product link. */
export const giftSearchUrl = (title: string) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(title)}`

/** Where "View deal" should go: the product link, or a search for it when there isn't one. */
export function dealLink(d: { url?: string | null; title: string }) {
  if (!isWebLink(d.url)) return { href: giftSearchUrl(d.title), direct: false }
  const href = d.url.trim()
  return { href, direct: !href.startsWith("https://www.google.com/search?tbm=shop") }
}

/** Break a long evidence note into short points: by line, or else by sentence. */
export function notePoints(note: string | null | undefined): string[] {
  const text = (note ?? "").trim()
  if (!text) return []
  const lines = text.split(/\n+/).map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean)
  if (lines.length > 1) return lines
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z$"(])/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * How a list counts progress when the owner hasn't picked: whatever people's details use.
 * Budgets only → dollars; gift counts only → gifts; some of each → both.
 */
export function inferTrackMode(people: Pick<Recipient, "budget" | "gift_target" | "gift_count">[]): TrackMode {
  const budgets = people.some((r) => Number(r.budget) > 0)
  const gifts = people.some((r) => Number(r.gift_target) > 0)
  return budgets && gifts ? "both" : gifts ? "count" : "budget"
}
