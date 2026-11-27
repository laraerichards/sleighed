// Shared plumbing for a Sleighed agent: checks each request really came from Sleighed (HMAC
// signature), answers "ping", and lets your own browser reach it when it runs on your computer.
import http from "node:http"
import { createHmac, timingSafeEqual } from "node:crypto"

export function startAgent(findGifts, { name = "My agent" } = {}) {
  const SECRET = process.env.SLEIGHED_SECRET
  const PORT = Number(process.env.PORT ?? 8787)
  if (!SECRET) {
    console.error("Set SLEIGHED_SECRET (Sleighed → Deal checks → Your agent → Show signing secret).")
    process.exit(1)
  }

  const verify = (req, body) => {
    const ts = String(req.headers["x-sleighed-timestamp"] ?? "")
    const sig = String(req.headers["x-sleighed-signature"] ?? "")
    if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false // reject old/replayed requests
    const expected = "sha256=" + createHmac("sha256", SECRET).update(`${ts}.${body}`).digest("hex")
    return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  }

  // When the agent runs on your computer, your browser on the Sleighed site calls it directly.
  const cors = {
    "access-control-allow-origin": process.env.SLEIGHED_ORIGIN ?? "*",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-sleighed-timestamp, x-sleighed-signature",
    "access-control-allow-private-network": "true",
  }

  http
    .createServer(async (req, res) => {
      if (req.method === "OPTIONS") return res.writeHead(204, cors).end()
      let body = ""
      for await (const chunk of req) body += chunk
      if (req.method !== "POST" || !verify(req, body)) return res.writeHead(401, cors).end("bad signature")
      try {
        const task = JSON.parse(body)
        const reply = task.task === "ping" ? { ok: true, name } : await findGifts(task)
        res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(reply))
      } catch (e) {
        console.error(e)
        res.writeHead(500, cors).end(String(e?.message ?? e))
      }
    })
    .listen(PORT, () => console.log(`🧝 ${name} is ready on http://localhost:${PORT}. Put that address in Sleighed and press Test connection.`))
}

/** A short brief built from what Sleighed sends, for any AI. */
export function brief(task) {
  const r = task.recipient
  const existing = (task.existing_deals ?? []).map((d) => `- ${d.title} @ ${d.retailer} $${d.price ?? "?"} ${d.url}`).join("\n")
  return [
    `Recipient: ${r.name}${r.relationship ? ` (${r.relationship})` : ""}. Budget $${r.budget}${r.gift_target ? `, about ${r.gift_target} gifts` : ""}.`,
    `Interests: ${r.interests}`,
    r.gift_ideas ? `Ideas: ${r.gift_ideas}` : "",
    r.avoid ? `Avoid: ${r.avoid}` : "",
    r.stores?.length ? `Stores to check first: ${r.stores.join(", ")}` : "",
    `Shopper location: ${task.location}. Today: ${task.today}. Gifts must arrive by Dec 24.`,
    existing ? `Already found (re-check prices):\n${existing}` : "",
    "Find the 4-6 best gift candidates live right now, each with a direct purchase link, current price and price evidence.",
  ]
    .filter(Boolean)
    .join("\n")
}

export const toJsonInstructions = (task) =>
  `Convert the research into JSON matching the schema. Copy facts exactly; use null for anything not confirmed. Write "summary" as ${task.agent.name}, the family's deal elf, in one or two sentences that are ${task.agent.voice}. Category must be one of: ${(task.categories ?? []).join(", ")}.`
