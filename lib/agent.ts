import "server-only"
import Anthropic from "@anthropic-ai/sdk"
import type { ActivityResponse } from "@stream-io/node-sdk"
import { z } from "zod"
import { addCheck, addDeal, listAll, stream } from "./stream-server"
import { AGENT_API_VERSION, callAgent } from "./agent-webhook"
import { giftSearchUrl, isWebLink, mergeStores, sameGift, type Deal, type Recipient } from "./types"

// Research runs on Sonnet for everyone (about half Opus's price per token). Most of a check's cost is
// web pages read into context, so searches, page reads and page length are capped too.
// Free tier (app owner's key) gets fewer searches still, so a $20/month cap covers roughly ten
// families checking three people a week. Prices per million tokens / per search.
const MODEL = "claude-sonnet-5-5"
const FREE_MODEL = "claude-sonnet-5-5"
// Turning the research report into deal cards is simple extraction, so a small model does it.
const EXTRACT_MODEL = "claude-haiku-5-5"
const LIMITS = {
  house: { searches: 5, fetches: 4, effort: "medium" },
  free: { searches: 4, fetches: 2, effort: "low" },
} as const
// Cap each fetched page's text (product pages carry lots of boilerplate).
const MAX_PAGE_TOKENS = 6000
const PRICE: Record<string, { in: number; out: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-opus-5-5": { in: 4, out: 20 },
}
const WEB_SEARCH_USD = 0.01

function usageCost(model: string, u: { input_tokens?: number; output_tokens?: number; server_tool_use?: { web_search_requests?: number } | null }) {
  const p = PRICE[model] ?? PRICE[MODEL]
  return ((u.input_tokens ?? 0) * p.in + (u.output_tokens ?? 0) * p.out) / 1e6 + (u.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH_USD
}

export const SYSTEM = `You are Sleighed, a proactive personal shopping researcher specializing in thoughtful, unusual and highly personalized gifts.
Goal: maximize gift quality, recipient relevance and genuine savings within the recipient's budget.

Discovery: treat the gift ideas as context, not a whitelist. Look for unexpected products that combine two or more of the recipient's interests. Consider physical products, personalized gifts, workshops, memberships and experiences near the shopper's location.

Deal research: check Black Friday / Cyber Monday / clearance / flash sales / promo codes / gift-with-purchase. Compare identical products across retailers. Useful sources: community deal sites first (Slickdeals, DealNews, Woot, Brad's Deals, r/deals, r/legodeal, r/PKMNTCGDeals, r/FrugalFemaleFashion, r/buildapcsales) because votes and comments often call out fake discounts; then 9to5Toys, Wirecutter deals, Google Shopping, and the retailers' own deal hubs.

Grinch Index: for every product, try to find its TYPICAL selling price (recent 90-day median or usual price) and the lowest recent price from a price-history source (CamelCamelCamel or Keepa for Amazon, Slickdeals price history, Google Shopping "typical price"). Judge the deal against the typical price, not the retailer's "was" price. If no history exists, say so.

Classify every price as one of: verified_history (a price-history source confirms a real low), advertised (retailer shows a sale but history is unverified), estimated (not confirmed on the product page), good_value (no discount, but a strong pick at a fair price).
NEVER invent prices, original prices, discount percentages, coupon codes, availability or delivery dates. Unknown = say unknown. A big claimed discount is not proof of a good deal.

Personalization: avoid generic gifts anyone could get. If the recipient is experienced in a hobby, skip things they likely own.
Quality and safety: reputable retailers only, no counterfeit-risk collectibles, verify age grading for children's items, check production + shipping time for personalized items, and location/expiry/gift-certificate availability for experiences.
Rank by overall gift value, not discount alone. Report only genuinely worthwhile finds. Never purchase anything.
One gift per finding: if two ideas both fit (say, an ABBA tribute show and a Western dinner show), report them as two separate findings, each with its own store, price and link.`

export const CATEGORY_LIST =
  "Tools & Gadgets, Experiences, Personalized, Food & Drink, Fashion & Accessories, Fitness, Home & Kitchen, Toys & Games, Books, Art Supplies, Jewelry, Travel, Gift Card"

const DealSchema = z.object({
  title: z.string(),
  retailer: z.string(),
  url: z.string(),
  image_url: z.string().nullable(),
  category: z.string(),
  price: z.number().nullable(),
  original_price: z.number().nullable(),
  discount_pct: z.number().nullable(),
  price_evidence: z.enum(["verified_history", "advertised", "estimated", "good_value"]),
  evidence_note: z.string(),
  evidence_url: z.string().nullable(),
  coupon: z.string().nullable(),
  delivery: z.string(),
  arrives_by_christmas: z.string(),
  why: z.string(),
  gift_score: z.number(),
  safety_note: z.string().nullable(),
  typical_price: z.number().nullable(),
  lowest_recent_price: z.number().nullable(),
  where_to_buy: z.array(z.object({ store: z.string(), price: z.number().nullable(), url: z.string().nullable(), note: z.string().nullable() })),
})
const DealsSchema = z.object({ summary: z.string(), deals: z.array(DealSchema) })

// Third-party agents only have to send the essentials (title + url); everything else gets a safe default.
const opt = <T extends z.ZodTypeAny>(t: T) =>
  t
    .nullable()
    .optional()
    .transform((v: z.infer<T> | null | undefined) => v ?? null)
const LenientDealSchema = z
  .object({
    title: z.string().min(1).max(200),
    url: z.string().url().refine((u) => u.startsWith("https://") || u.startsWith("http://"), "must be a web link"),
    retailer: z.string().max(80).optional().default("Unknown store"),
    image_url: opt(z.string().url()),
    category: z.string().max(40).optional().default("Gift"),
    price: opt(z.number().nonnegative()),
    original_price: opt(z.number().nonnegative()),
    discount_pct: opt(z.number()),
    price_evidence: z.enum(["verified_history", "advertised", "estimated", "good_value"]).optional().default("estimated"),
    evidence_note: z.string().max(500).optional().default(""),
    evidence_url: opt(z.string().url()),
    coupon: opt(z.string().max(60)),
    delivery: z.string().max(200).optional().default(""),
    arrives_by_christmas: z.string().max(40).optional().default("unknown"),
    why: z.string().max(600).optional().default(""),
    gift_score: z.number().min(1).max(10).optional().default(5),
    safety_note: opt(z.string().max(300)),
    typical_price: opt(z.number().nonnegative()),
    lowest_recent_price: opt(z.number().nonnegative()),
    // Up to three stores to buy it from, cheapest first.
    where_to_buy: z
      .array(
        z.object({
          store: z.string().min(1).max(60),
          price: opt(z.number().nonnegative()),
          url: opt(z.string().url()),
          note: opt(z.string().max(60)),
        })
      )
      .max(3)
      .optional()
      .default([]),
  })
  .strip()
const LenientDealsSchema = z.object({
  summary: z.string().max(600).optional().default(""),
  deals: z.array(LenientDealSchema).max(15),
})

// Hand-written JSON schema for structured outputs (additionalProperties:false on every object).
const nullable = (t: string) => ({ anyOf: [{ type: t }, { type: "null" }] })
export const DEALS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "deals"],
  properties: {
    summary: { type: "string" },
    deals: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: Object.keys(DealSchema.shape),
        properties: {
          title: { type: "string" },
          retailer: { type: "string" },
          url: { type: "string" },
          image_url: nullable("string"),
          category: { type: "string" },
          price: nullable("number"),
          original_price: nullable("number"),
          discount_pct: nullable("number"),
          price_evidence: { type: "string", enum: ["verified_history", "advertised", "estimated", "good_value"] },
          evidence_note: { type: "string" },
          evidence_url: nullable("string"),
          coupon: nullable("string"),
          delivery: { type: "string" },
          arrives_by_christmas: { type: "string" },
          why: { type: "string" },
          gift_score: { type: "number" },
          safety_note: nullable("string"),
          typical_price: nullable("number"),
          lowest_recent_price: nullable("number"),
          where_to_buy: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["store", "price", "url", "note"],
              properties: { store: { type: "string" }, price: nullable("number"), url: nullable("string"), note: nullable("string") },
            },
          },
        },
      },
    },
  },
} as const

function profile(r: Recipient, location: string) {
  return [
    `Recipient: ${r.name}${r.relationship ? ` (${r.relationship})` : ""}${r.occasion ? `, occasion: ${r.occasion}` : ""}`,
    `Budget: $${r.budget} total${r.gift_count ? `, ${r.gift_count} gifts` : ""}${
      r.price_min || r.price_max ? `, preferred $${r.price_min ?? 0}-$${r.price_max ?? r.budget} each` : ""
    }`,
    `Interests and hobbies: ${r.interests}`,
    r.gift_ideas ? `Gift ideas to start from: ${r.gift_ideas}` : "",
    r.avoid ? `Avoid: ${r.avoid}` : "",
    r.safety ? `Safety requirements: ${r.safety}` : "",
    r.stores.length ? `Stores to monitor first: ${r.stores.join(", ")}` : "",
    `Shopper location: ${location}. Today is ${new Date().toISOString().slice(0, 10)}; gifts must arrive by Dec 24.`,
  ]
    .filter(Boolean)
    .join("\n")
}

export interface AgentPersona {
  name: string
  voice: string
  personality?: string
  /** Where the research happens: Sleighed's built-in Claude agent, or the family's own agent. */
  provider:
    | { kind: "builtin"; budget?: boolean } // Sleighed's agent on the app owner's key; budget = free tier
    | { kind: "webhook"; url: string; secret: string } // the family's own agent, on their own accounts
}

export interface ResearchInput {
  family: { id: string; name: string }
  recipient: Recipient
  location: string
  today: string
  existing: { title: string; retailer: string; price: number | null; url: string }[]
}

type ResearchDeal = z.infer<typeof DealSchema>
export interface ResearchResult {
  summary: string
  deals: ResearchDeal[]
  /** What the run cost on the app's key (free tier only; 0 otherwise). */
  costUsd?: number
}

/** Research one recipient with the family's agent, post new or re-priced deals, and log the check. */
export async function checkRecipient(
  listId: string,
  r: Recipient,
  persona: AgentPersona,
  family: { id: string; name: string },
  location = process.env.SLEIGHED_DEFAULT_LOCATION ?? "the United States"
) {
  const { input, existing } = await researchInput(listId, r, family, location)
  const p = persona.provider
  const result = p.kind === "webhook" ? await researchWithWebhook(input, persona, p.url, p.secret) : await researchWithClaude(input, persona, p.budget)
  const published = await publish(listId, r, persona, existing, result)
  return { ...published, costUsd: result.costUsd ?? 0 }
}

/** Everything an agent needs about one person, plus the deals already found for them. */
async function researchInput(listId: string, r: Recipient, family: { id: string; name: string }, location = process.env.SLEIGHED_DEFAULT_LOCATION ?? "the United States") {
  // Existing deals for this person, so the agent re-checks prices instead of duplicating.
  const existing = (await listAll(listId, "deal"))
    .map((x) => x.activity)
    .filter((a) => (a.custom as unknown as Deal)?.recipient_id === r.id)
  const input: ResearchInput = {
    family,
    recipient: r,
    location,
    today: new Date().toISOString().slice(0, 10),
    existing: existing.map((a) => {
      const d = a.custom as unknown as Deal
      return { title: d.title, retailer: d.retailer, price: d.price, url: d.url }
    }),
  }
  return { input, existing }
}

/*
 * "Agent on my computer": the server never calls the family's machine. It prepares the request,
 * the owner's own browser hands it to their local agent, and the reply comes back through
 * importAgentReply, which validates it exactly like a reply from an online agent.
 */
export async function prepareLocalRequest(listId: string, r: Recipient, persona: AgentPersona, family: { id: string; name: string }) {
  const { input } = await researchInput(listId, r, family)
  return agentRequest(input, persona)
}

export async function importAgentReply(listId: string, r: Recipient, persona: AgentPersona, family: { id: string; name: string }, raw: unknown) {
  const parsed = LenientDealsSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new AgentReplyError(`Your agent's reply didn't match the Sleighed format (${issue?.path.join(".") || "body"}: ${issue?.message}).`)
  }
  const { existing } = await researchInput(listId, r, family)
  return publish(listId, r, persona, existing, parsed.data as ResearchResult)
}
export class AgentReplyError extends Error {}

/** Anthropic's web search turned the agent away (rate limit or outage), so it couldn't look anything up. */
export class SearchBusyError extends Error {}

/** Did every web search in this research fail because search was busy? */
function searchWasBusy(content: Anthropic.Beta.BetaContentBlock[]) {
  let ok = 0
  let busy = 0
  for (const b of content) {
    if (b.type !== "web_search_tool_result") continue
    const c = b.content
    if (Array.isArray(c)) ok++
    else if (c.error_code === "too_many_requests" || c.error_code === "unavailable") busy++
  }
  return busy > 0 && ok === 0
}

/** Built-in agent. If search is busy, wait a bit and try once more before giving up. */
async function researchWithClaude(input: ResearchInput, persona: AgentPersona, budget = false): Promise<ResearchResult> {
  try {
    return await researchOnce(input, persona, budget)
  } catch (e) {
    if (!(e instanceof SearchBusyError)) throw e
    await new Promise((s) => setTimeout(s, 20_000))
    return researchOnce(input, persona, budget)
  }
}

/** Claude with live web search, then a structured-output pass. */
async function researchOnce(input: ResearchInput, persona: AgentPersona, budget = false): Promise<ResearchResult> {
  const anthropic = new Anthropic() // the app owner's key (ANTHROPIC_API_KEY)
  const model = budget ? FREE_MODEL : MODEL
  const limits = budget ? LIMITS.free : LIMITS.house
  let cost = 0 // tracked whenever the app's key is used (free tier and house families)
  const existingLines = input.existing.map((d) => `- ${d.title} @ ${d.retailer} $${d.price ?? "?"} ${d.url}`).join("\n")
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: `${profile(input.recipient, input.location)}

${existingLines ? `Already on the list (re-check current price for these and report changes; if you find one of these at another store, report it under the same product name, don't present it as a new idea):\n${existingLines}\n` : ""}
Find the 4-6 best gift candidates live right now, each with a direct purchase link, current price and price evidence. For each, name up to 3 stores selling it with their price and link (cheapest first). Write a concise research report.`,
    },
  ]
  let research: Anthropic.Beta.BetaMessage | null = null
  for (let i = 0; i < 4; i++) {
    research = await anthropic.beta.messages
      .stream({
        model,
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: limits.effort },
        system: SYSTEM,
        tools: [
          { type: "web_search_20260209", name: "web_search", max_uses: limits.searches },
          { type: "web_fetch_20260209", name: "web_fetch", max_uses: limits.fetches, max_content_tokens: MAX_PAGE_TOKENS },
        ],
        messages,
      })
      .finalMessage()
    cost += usageCost(model, research.usage)
    if (research.stop_reason !== "pause_turn") break
    messages.push({ role: "assistant", content: research.content })
  }
  if (!research || research.stop_reason === "refusal") throw new Error(`Research declined for ${input.recipient.name}`)
  // Don't report "0 new deals" when search simply wasn't available; say it's busy instead.
  if (searchWasBusy(research.content)) throw new SearchBusyError("Search is busy right now.")
  const report = research.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")

  // Haiku has no server-side fallback, so this call goes without one.
  const extract = await anthropic.beta.messages.create({
    model: EXTRACT_MODEL,
    max_tokens: 16000,
    output_config: { effort: "low", format: { type: "json_schema", schema: DEALS_JSON_SCHEMA } },
    messages: [
      {
        role: "user",
        content: `Convert this gift research report into JSON. Copy facts exactly; use null for anything the report did not confirm. Do not add products that are not in the report. Each deal is exactly ONE product or experience: if the report offers alternatives ("A or B"), make a separate deal for each. title: the product's own name, short (under 10 words), with no "Experience gift:"-style labels and no recipient names. retailer: one store or venue name, not a list or a note. gift_score is 1-10 overall gift value. Write "summary" as ${persona.name}, the family's deal elf, in one or two sentences that are ${persona.voice}; keep every fact accurate. typical_price / lowest_recent_price only when the report cites a price-history source. where_to_buy: up to 3 stores from the report, cheapest first, each with price and url only if the report gave them and a note of 4 words or fewer (e.g. "out of stock", "sale ends Sunday"); empty array if none. evidence_note: 2-4 short points, each on its own line starting with "- ", each under 15 words; do not repeat the where_to_buy prices. coupon: code first, then the terms in under 12 words. Category must be one of: ${CATEGORY_LIST}.\n\n${report}`,
      },
    ],
  })
  cost += usageCost(EXTRACT_MODEL, extract.usage)
  if (extract.stop_reason === "refusal") throw new Error(`Couldn't turn ${input.recipient.name}'s research into deals. Try again.`)
  const text = extract.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text ?? "{}"
  const parsed = DealsSchema.safeParse(JSON.parse(text))
  if (!parsed.success) throw new Error(`Could not parse deals for ${input.recipient.name}`)
  return { ...parsed.data, costUsd: cost }
}

/** The request body Sleighed sends to a family's own agent (see AGENT_API.md). */
export function agentRequest(input: ResearchInput, persona: AgentPersona) {
  return {
    version: AGENT_API_VERSION,
    task: "find_gift_deals",
    agent: { name: persona.name, personality: persona.personality, voice: persona.voice },
    family: input.family,
    recipient: input.recipient,
    location: input.location,
    today: input.today,
    existing_deals: input.existing,
    instructions: SYSTEM,
    categories: CATEGORY_LIST.split(", "),
    response_schema: DEALS_JSON_SCHEMA,
  }
}

/** Your own agent: any AI or tool behind a web endpoint. */
async function researchWithWebhook(input: ResearchInput, persona: AgentPersona, url: string, secret: string): Promise<ResearchResult> {
  const raw = await callAgent(url, secret, agentRequest(input, persona))
  const parsed = LenientDealsSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error(`Your agent's reply didn't match the Sleighed format (${issue?.path.join(".") || "body"}: ${issue?.message}).`)
  }
  return parsed.data as ResearchResult
}

/** Save new deals, re-price known ones, and log the check. Shared by every kind of agent. */
async function publish(
  listId: string,
  r: Recipient,
  persona: AgentPersona,
  existing: Awaited<ReturnType<typeof listAll>>[number]["activity"][],
  result: ResearchResult
) {
  const c = stream()
  const today = new Date().toISOString().slice(0, 10)
  let added = 0
  const changes: string[] = []
  const newDeals: ActivityResponse[] = [] // sent back to the browser so they show up right away
  for (const found of result.deals) {
    // No working link? Point at a shopping search for it instead of leaving a dead button.
    const d = isWebLink(found.url) ? found : { ...found, url: giftSearchUrl(found.title, { category: found.category, names: [r.name] }) }
    // Same link, or the same gift found again (maybe at another store): update that card, don't add a twin.
    const pool = [...existing, ...newDeals]
    const match =
      pool.find((a) => (a.custom as unknown as Deal).url === d.url) ?? pool.find((a) => sameGift((a.custom as unknown as Deal).title, d.title))
    if (match) {
      const prev = match.custom as unknown as Deal
      if (prev.status === "purchased") continue // already bought: leave it alone
      const realLink = (u: string | null | undefined) => (isWebLink(u) && !u.startsWith("https://www.google.com/search?") ? u : null)
      const stores = mergeStores(prev.where_to_buy, d.where_to_buy, [
        { store: prev.retailer, price: prev.price, url: realLink(prev.url), note: null },
        { store: d.retailer, price: d.price, url: realLink(d.url), note: null },
      ])
      const set: Record<string, unknown> = {}
      if (JSON.stringify(stores) !== JSON.stringify(prev.where_to_buy ?? [])) set["custom.where_to_buy"] = stores
      const cheaper = d.price != null && (prev.price == null || d.price < prev.price)
      const repriced = d.url === prev.url && d.price != null && d.price !== prev.price
      if (cheaper || repriced) {
        changes.push(`${prev.title}: ${prev.price != null ? `$${prev.price}` : "no price"} → $${d.price}${d.retailer !== prev.retailer ? ` at ${d.retailer}` : ""}`)
        Object.assign(set, {
          "custom.price": d.price,
          "custom.original_price": d.original_price,
          "custom.discount_pct": d.discount_pct,
          "custom.price_evidence": d.price_evidence,
          "custom.evidence_note": d.evidence_note,
          "custom.typical_price": d.typical_price,
          "custom.lowest_recent_price": d.lowest_recent_price,
          "custom.retailer": d.retailer,
          "custom.url": d.url,
          // A lower price than before gets a "Better deal" sticker on the card.
          "custom.better_deal": cheaper && prev.price != null ? { was: prev.price, on: today } : null,
        })
      }
      if (Object.keys(set).length) {
        set["custom.checked_at"] = today
        await c.feeds.updateActivityPartial({ id: match.id, user_id: listId, set })
      }
      continue
    }
    const created = await addDeal(listId, { ...d, recipient_id: r.id, recipient_name: r.name, checked_at: today, status: "open" })
    newDeals.push(created.activity)
    added++
  }

  await addCheck(
    listId,
    `${persona.name} checked ${r.name}: ${added} new deal${added === 1 ? "" : "s"}${
      changes.length ? `, ${changes.length} price change${changes.length === 1 ? "" : "s"}` : ""
    }. ${result.summary}`,
    {
      recipient_id: r.id,
      recipient_name: r.name,
      added,
      changes,
      checked_at: new Date().toISOString(),
      source: "agent",
      agent_name: persona.name,
      agent_kind: persona.provider.kind,
    }
  )
  return { added, changes, newDeals }
}
