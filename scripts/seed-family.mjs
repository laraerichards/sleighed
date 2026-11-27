// Seeds a family list in Stream: feed groups, people, and deals.
// Usage: node scripts/seed-family.mjs <listId> [--groups-only] [--reset]   → your family from agent/private/gift-config.json
//        node scripts/seed-family.mjs --sample [--reset]   → generic demo list "sample" (Dad, Mom, Brother, Nephew)
import fs from "node:fs"
import path from "node:path"
import { StreamClient } from "@stream-io/node-sdk"

function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2]
  }
}
loadEnv(".env.local")
loadEnv(".env")

const key = process.env.STREAM_API_KEY ?? process.env.NEXT_PUBLIC_STREAM_API_KEY
const secret = process.env.STREAM_API_SECRET
if (!key || !secret) throw new Error("Run `getstream env --target next` first")
const c = new StreamClient(key, secret)

const args = process.argv.slice(2)
const SAMPLE = args.includes("--sample")
const listId = args.find((a) => !a.startsWith("--")) ?? (SAMPLE ? "sample" : null)
if (!listId) throw new Error("Pass a list id, or --sample")

for (const id of ["recipients", "deals", "purchased", "checks", "shared"]) {
  await c.feeds.getOrCreateFeedGroup({ id, default_visibility: "visible", activity_selectors: [{ type: "current_feed" }] })
  console.log("feed group ok:", id)
}
if (args.includes("--groups-only")) process.exit(0)

await c.upsertUsers([{ id: listId, name: SAMPLE ? "Sample Family" : listId, role: "user" }])
for (const g of ["recipients", "deals", "purchased", "checks"]) await c.feeds.feed(g, listId).getOrCreate({ user_id: listId })

async function all(group) {
  const res = await c.feeds.feed(group, listId).getOrCreate({ user_id: listId, limit: 100 })
  return res.activities
}

if (args.includes("--reset")) {
  for (const g of ["recipients", "deals", "checks"]) for (const a of await all(g)) await c.feeds.deleteActivity({ id: a.id, hard_delete: true })
  console.log("cleared recipients, deals, checks")
}

// Your own family lives in agent/private/ (gitignored). The sample family ships with the repo.
const cfg = JSON.parse(fs.readFileSync(SAMPLE ? "agent/sample-config.json" : "agent/private/gift-config.json", "utf8"))
const recipients = cfg.recipients.map((r) => ({
  id: r.id,
  name: r.name,
  relationship: r.relationship ?? (r.age ? `Age ${r.age}` : undefined),
  occasion: r.occasion ?? "Christmas",
  budget: r.budget,
  gift_count: r.gift_count,
  interests: [...(r.interests ?? []), ...(r.context ?? []), ...(r.notes ?? []), r.difficulty, r.experience_level].filter(Boolean).join(", "),
  gift_ideas: (r.gift_ideas ?? []).join(", "),
  avoid: (r.avoid ?? []).join(", "),
  stores: r.preferred_retailers ?? ["Amazon", "Etsy", "Target"],
  price_min: r.preferred_price_per_gift?.[0],
  price_max: r.preferred_price_per_gift?.[1],
  safety: (r.safety_requirements ?? []).join(", "),
}))

const existingRecipients = new Map((await all("recipients")).map((a) => [a.custom?.id, a.id]))
for (const r of recipients) {
  if (existingRecipients.has(r.id)) continue
  await c.feeds.addActivity({ type: "recipient", feeds: [`recipients:${listId}`], user_id: listId, text: r.name, custom: r })
}
console.log(`people: ${recipients.length}`)

const byId = Object.fromEntries(recipients.map((r) => [r.id, r]))
const existingUrls = new Set((await all("deals")).map((a) => a.custom?.url))
// Sample deals ship in agent/sample-deals.json; your own research files go in agent/private/research/*.json.
const dealFiles = SAMPLE
  ? ["agent/sample-deals.json"]
  : fs.existsSync("agent/private/research")
    ? fs.readdirSync("agent/private/research").filter((f) => f.endsWith(".json") && f !== "deal-sites.json").map((f) => path.join("agent/private/research", f))
    : []
let added = 0
const perRecipient = {}
for (const f of dealFiles) {
  const deals = JSON.parse(fs.readFileSync(f, "utf8"))
  for (const d of deals) {
    const r = byId[d.recipient_id]
    if (!r || !d.url || existingUrls.has(d.url)) continue
    const deal = { ...d, recipient_name: r.name, status: "open", checked_at: d.checked_at ?? new Date().toISOString().slice(0, 10) }
    await c.feeds.addActivity({ type: "deal", feeds: [`deals:${listId}`], user_id: listId, text: d.title, custom: deal })
    existingUrls.add(d.url)
    perRecipient[r.id] = (perRecipient[r.id] ?? 0) + 1
    added++
  }
}
for (const [rid, n] of Object.entries(perRecipient)) {
  await c.feeds.addActivity({
    type: "check",
    feeds: [`checks:${listId}`],
    user_id: listId,
    text: `Checked ${byId[rid].name}: ${n} new deal${n === 1 ? "" : "s"} from the seed data.`,
    custom: { recipient_id: rid, recipient_name: byId[rid].name, added: n, changes: [], checked_at: new Date().toISOString(), source: "seed" },
  })
}
console.log(`deals added: ${added}`)
