import { giftSearchUrl, type Deal, type Recipient } from "@/lib/types"

/**
 * Pretend "Ask Jingle" results for the look-only sample family. No AI runs and nothing is saved:
 * the sample never calls the real agent. Prices are examples, and each card says so.
 */
const FINDS: Record<string, { title: string; retailer: string; price: number; category: string; why: string }[]> = {
  dad: [
    { title: "Wooden mechanical clock kit", retailer: "Etsy", price: 48, category: "Tools & Gadgets", why: "A weekend build for a tinkerer who owns every tool already." },
    { title: "Hot sauce of the month club (3 months)", retailer: "Fuego Box", price: 60, category: "Food & Drink", why: "Spicy food plus a surprise every month." },
  ],
  mom: [
    { title: "Microscope slide earrings", retailer: "Etsy", price: 28, category: "Jewelry", why: "Statement earrings for a lab scientist." },
    { title: "Insulated food jar with spoon", retailer: "Target", price: 24, category: "Home & Kitchen", why: "Hot lunch on the go, no microwave line." },
  ],
  boyfriend: [
    { title: "Pour-over coffee starter kit", retailer: "Amazon", price: 39, category: "Food & Drink", why: "For the coffee nerd: dripper, filters and a gooseneck kettle." },
    { title: "Record cleaning brush and spray set", retailer: "Amazon", price: 22, category: "Tools & Gadgets", why: "Keeps his vinyl sounding new." },
  ],
  brother: [
    { title: "LEGO Technic race car", retailer: "LEGO", price: 50, category: "Toys & Games", why: "Engineering plus building, right in his wheelhouse." },
    { title: "Card display case with UV protection", retailer: "Amazon", price: 30, category: "Toys & Games", why: "Shows off his best Pokemon cards." },
  ],
  sister: [
    { title: "Korean sheet mask sampler (20 pack)", retailer: "Ulta", price: 25, category: "Fashion & Accessories", why: "Self-care night in a box." },
    { title: "Overnight lip sleeping mask", retailer: "Sephora", price: 24, category: "Fashion & Accessories", why: "A cult favorite for lip care." },
  ],
}
const GENERIC = [
  { title: "Cozy candle trio", retailer: "Target", price: 30, category: "Home & Kitchen", why: "A safe, cozy pick while you add their interests." },
  { title: "Personalized photo calendar", retailer: "Shutterfly", price: 25, category: "Personalized", why: "Family photos all year." },
]

/** The next pretend find for this person that isn't on the list yet. */
export function pretendFind(r: Recipient, takenTitles: string[]): Deal {
  const pool = FINDS[r.id] ?? GENERIC
  const pick = pool.find((f) => !takenTitles.includes(f.title)) ?? pool[takenTitles.length % pool.length]
  return {
    recipient_id: r.id,
    recipient_name: r.name,
    title: pick.title,
    retailer: pick.retailer,
    url: giftSearchUrl(pick.title),
    image_url: null,
    category: pick.category,
    price: pick.price,
    original_price: null,
    discount_pct: null,
    price_evidence: "estimated",
    evidence_note: "- Pretend find: the sample family doesn't run the real agent\n- In your own family, Jingle checks real stores and prices",
    delivery: "",
    arrives_by_christmas: "unknown",
    why: pick.why,
    gift_score: 7,
    checked_at: new Date().toISOString().slice(0, 10),
    status: "open",
    is_new: true,
  }
}
