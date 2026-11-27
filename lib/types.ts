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
  /** Set when a re-check found it cheaper than before: shows a "Better deal" sticker. */
  better_deal?: { was: number; on: string } | null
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
const EXPERIENCE = /\b(tickets?|show|concert|class|workshop|tour|experience|voucher|membership|lesson|tasting|dinner)\b/i

/**
 * Turn an agent's gift title into a short search: drop "Experience gift:"-style labels, notes in
 * parentheses, "for Larry and Robin" (names never go to Google), and extra options after " or ".
 */
export function giftSearchTerms(title: string, opts: { names?: string[] } = {}) {
  let t = title
    .replace(/\(([^)]*)\)/g, (_m, inner: string) => (/\d{3,}/.test(inner) ? ` ${inner} ` : " ")) // keep model numbers like (10473)
    .replace(/^[^:]{0,40}:\s*/, (m) => (m.split(/\s+/).length <= 5 ? "" : m)) // "Experience gift: …"
    .replace(/\s+for\s+.*$/i, "") // "… for Larry and Robin"
  t = t.split(/\s+or\s+/i)[0] // "A or B" → "A"
  for (const n of opts.names ?? []) if (n.trim()) t = t.replace(new RegExp(`\\b${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}('s)?\\b`, "gi"), " ")
  return t.replace(/[“”"]/g, "").replace(/\s+/g, " ").trim().split(" ").slice(0, 10).join(" ")
}

/**
 * A search for a gift when there's no working product link. Experiences (shows, classes, tickets)
 * use a regular web search; things use Google Shopping. Optionally limited to one store.
 */
export function giftSearchUrl(title: string, opts: { store?: string; category?: string; names?: string[] } = {}) {
  const terms = giftSearchTerms(title, opts) || title.slice(0, 60)
  const experience = opts.category === "Experiences" || EXPERIENCE.test(terms)
  const q = [terms, experience && !/tickets?/i.test(terms) ? "tickets" : "", opts.store ?? ""].filter(Boolean).join(" ")
  return experience
    ? `https://www.google.com/search?q=${encodeURIComponent(q)}`
    : `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}`
}

const isOurSearch = (u: string) => u.startsWith("https://www.google.com/search?")

/** Where "View deal" should go: the product link, or a search for it when there isn't one. */
export function dealLink(d: { url?: string | null; title: string; category?: string; recipient_name?: string }) {
  // No real link (or an older search link): build a clean search from the title.
  if (!isWebLink(d.url) || isOurSearch(d.url.trim()))
    return { href: giftSearchUrl(d.title, { category: d.category, names: d.recipient_name ? [d.recipient_name] : [] }), direct: false }
  return { href: d.url.trim(), direct: true }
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

const FILLER = new Set(["the", "a", "an", "and", "with", "for", "of", "in", "set", "kit", "pack", "gift", "new", "edition", "by"])
const giftWords = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))

/** Same gift, even if found at another store or worded a little differently? */
export function sameGift(a: string, b: string) {
  const x = giftWords(a)
  const y = giftWords(b)
  if (!x.length || !y.length) return false
  // A model number (like LEGO 10473) settles it either way.
  const nx = x.filter((w) => /\d{4,}/.test(w))
  const ny = y.filter((w) => /\d{4,}/.test(w))
  if (nx.length && ny.length) return nx.some((n) => ny.includes(n))
  const sx = new Set(x)
  const sy = new Set(y)
  const shared = [...sx].filter((w) => sy.has(w)).length
  return shared / Math.min(sx.size, sy.size) >= 0.8 && shared >= 2
}

type Store = { store: string; price: number | null; url: string | null; note: string | null }
/** Combine store lists (one entry per store, cheapest first, at most 3). */
export function mergeStores(...lists: (Store[] | null | undefined)[]): Store[] {
  const byStore = new Map<string, Store>()
  for (const s of lists.flat()) {
    if (!s?.store) continue
    const k = s.store.toLowerCase().trim()
    const prev = byStore.get(k)
    if (!prev || (s.price != null && (prev.price == null || s.price < prev.price))) byStore.set(k, { ...prev, ...s })
  }
  return [...byStore.values()].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)).slice(0, 3)
}
