import type { Metadata } from "next"

export const metadata: Metadata = { title: "Plug in your own agent — Sleighed" }

const request = `POST https://your-agent.example.com/sleighed
content-type: application/json
x-sleighed-timestamp: 1795800000
x-sleighed-signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>" with your secret>

{
  "version": "2026-11-27",
  "task": "find_gift_deals",            // or "ping" (Test connection): reply { "ok": true }
  "agent": { "name": "Jingle", "personality": "cheeky", "voice": "playful and a little cheeky…" },
  "family": { "id": "fam-…", "name": "The Kringle Family" },
  "recipient": { "name": "Dad", "relationship": "Dad", "budget": 150, "gift_target": 4,
                 "interests": "Engineering, cheese, ABBA…", "stores": ["Amazon", "Etsy"], "avoid": "…" },
  "location": "Chicago, Illinois",
  "today": "2026-11-27",
  "existing_deals": [ { "title": "…", "retailer": "…", "price": 44.95, "url": "https://…" } ],
  "instructions": "Sleighed's research rules (never invent prices, judge against typical price…)",
  "categories": ["Tools & Gadgets", "Experiences", "…"],
  "response_schema": { "…JSON Schema of the reply…" }
}`

const response = `200 OK
content-type: application/json

{
  "summary": "Found Dad a spicy cheese box at $5 off. Grate news. 🧀",   // shown in Deal checks
  "deals": [
    {
      "title": "Cheese Bros Hot & Spicy Collection",     // required
      "url": "https://cheesebros.com/…",                 // required
      "retailer": "Cheese Bros",
      "price": 44.95,
      "original_price": 49.95,
      "typical_price": 49.95,                            // powers the Grinch Index
      "price_evidence": "advertised",                    // verified_history | advertised | estimated | good_value
      "evidence_note": "Store shows $49.95 crossed out",
      "category": "Food & Drink",
      "why": "Combines his two food loves",
      "gift_score": 8,                                   // 1–10
      "delivery": "Ships in 2 days",
      "arrives_by_christmas": "yes"
    }
  ]
}`

const verify = `import { createHmac, timingSafeEqual } from "node:crypto"

function fromSleighed(req, rawBody, secret) {
  const ts = req.headers["x-sleighed-timestamp"]
  const sig = req.headers["x-sleighed-signature"] ?? ""
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false   // too old
  const expected = "sha256=" + createHmac("sha256", secret).update(ts + "." + rawBody).digest("hex")
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
}`

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-2xl bg-muted p-4 text-xs leading-relaxed">{children}</pre>
}

export default function AgentApiPage() {
  return (
    <main className="snow-bg min-h-svh">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
        <div>
          <div className="font-heading text-sm font-bold uppercase tracking-wide text-primary">Sleighed · for builders</div>
          <h1 className="font-heading text-4xl font-bold">🔌 Plug in your own agent</h1>
          <p className="mt-2 text-muted-foreground">
            Any AI or tool can be your family&apos;s deal elf: ChatGPT, Claude, Gemini, an n8n or Zapier flow, LangChain, a
            Stream Agent, or your own code. Sleighed never asks for your AI keys; your agent keeps them. Sleighed asks it to research one
            person at a time and shows whatever deals it sends back, Grinch Index and all.
          </p>
        </div>

        <section className="flex flex-col gap-3 rounded-3xl border-2 border-primary/30 bg-card p-5">
          <h2 className="font-heading text-2xl font-semibold">💻 Easiest: run it on your computer</h2>
          <p className="text-sm text-muted-foreground">
            Your AI key stays on your laptop. Sleighed&apos;s page talks to your agent through your own browser, so nothing
            needs to be on the internet. Deal checks work while your agent is running.
          </p>
          <ol className="list-inside list-decimal space-y-2 text-sm">
            <li>
              Install <a className="font-semibold underline" href="https://nodejs.org" target="_blank" rel="noreferrer">Node.js</a> (version 22 or newer).
            </li>
            <li>
              Make a folder and download these into it:{" "}
              {["agent-server.mjs", "chatgpt.mjs", "claude.mjs", "package.json"].map((f, i) => (
                <span key={f}>
                  {i > 0 && ", "}
                  <a className="font-mono font-semibold underline" href={`/agent-kit/${f}`}>
                    {f}
                  </a>
                </span>
              ))}
              .
            </li>
            <li>
              In Sleighed: <b>Deal checks → Set up your agent → 💻 On my computer</b> → <b>Show signing secret</b> and copy it.
            </li>
            <li>
              Open Terminal in that folder and start one:
              <Code>{`# ChatGPT (key from platform.openai.com → API keys)
OPENAI_API_KEY=sk-... SLEIGHED_SECRET=slgh_... node chatgpt.mjs

# or Claude (key from console.anthropic.com → API keys)
npm install
ANTHROPIC_API_KEY=sk-ant-... SLEIGHED_SECRET=slgh_... node claude.mjs`}</Code>
            </li>
            <li>
              Back in Sleighed, press <b>📡 Test connection</b>, then <b>Save agent</b>. Your agent is now the one checking deals.
            </li>
          </ol>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-2xl font-semibold">🔌 Or put it online</h2>
          <p className="text-sm text-muted-foreground">
            Same files, deployed anywhere with a public https address (or build your own in n8n, Zapier, LangChain…). Pick
            <b> 🔌 Online</b> in Sleighed instead. The format below is all your agent needs to follow.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-2xl font-semibold">1. Set it up (online)</h2>
          <ol className="list-inside list-decimal space-y-1 text-sm">
            <li>Deploy something with a public <b>https://</b> address that accepts POST requests.</li>
            <li>
              In Sleighed: <b>Deal checks → Set up your agent → 🔌 Your own agent</b>, paste the address, press <b>Show signing secret</b> and copy it into your agent.
            </li>
            <li>
              Press <b>📡 Test connection</b>. Sleighed sends <code>{`{ "task": "ping" }`}</code>; reply <code>{`{ "ok": true }`}</code>.
            </li>
            <li>Back on Deals, press <b>Ask Jingle to check deals</b>.</li>
          </ol>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-2xl font-semibold">2. What Sleighed sends</h2>
          <Code>{request}</Code>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-2xl font-semibold">3. What to send back</h2>
          <p className="text-sm text-muted-foreground">
            Only <code>title</code> and <code>url</code> are required; anything you leave out gets a sensible default. Up to 15
            deals, under 1&nbsp;MB, within 4 minutes. Never invent prices: use <code>null</code> when you don&apos;t know.
          </p>
          <Code>{response}</Code>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-2xl font-semibold">4. Check it&apos;s really Sleighed</h2>
          <Code>{verify}</Code>
        </section>

        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-heading text-2xl font-semibold">Example agent</h2>
          <p>
            Ready-made agents live in <code>examples/sleighed-agent/</code>: <code>chatgpt.mjs</code>, <code>claude.mjs</code>, and
            <code> server.mjs</code> (a pretend agent for testing). They share <code>agent-server.mjs</code>, which checks the
            signature and answers pings. Swap in any AI you like.
          </p>
          <p className="text-muted-foreground">
            Good to know: Sleighed only calls public https addresses, never follows redirects, and signs every request with your
            secret. Your agent runs on your own accounts, so there&apos;s no weekly limit.
          </p>
        </section>
      </div>
    </main>
  )
}
