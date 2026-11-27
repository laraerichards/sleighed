"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { useSleighed } from "./sleighed-app"

export type ProviderKind = "claude" | "webhook" | "local"

export interface AgentInfo {
  name: string
  personality: string
  provider: ProviderKind
  /** Family owned by an app admin: runs on the app's key, no limits. */
  house: boolean
  free: { offered: boolean; paused: boolean; peoplePerWeek: number; peopleLeftThisWeek: number; nextResetAt: string }
  webhook: { url: string | null; hasSecret: boolean }
  ready: boolean
}

const PERSONALITIES: { id: string; label: string; sample: string }[] = [
  { id: "cheeky", label: "🎉 Cheeky", sample: "Found Dad a spicy cheese box at $5 off. Grate news, honestly. 🧀" },
  { id: "straight", label: "🎯 Straight to the point", sample: "2 new deals for Dad. Cheese box down $5." },
  { id: "warm", label: "🤗 Warm & cozy", sample: "Two lovely finds for Dad today, and the cheese box is a little cheaper. 🎄" },
]

const BRAINS: { id: ProviderKind; title: string; blurb: string }[] = [
  { id: "claude", title: "✨ Sleighed's agent", blurb: "Nothing to set up. Free weekly check for a few people." },
  { id: "local", title: "💻 On my computer", blurb: "Run your own agent (ChatGPT, Claude…) on your laptop. Your keys stay with you." },
  { id: "webhook", title: "🔌 Online", blurb: "Your own agent at a public address: n8n, Zapier, your own server…" },
]

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long" })
const host = (u: string) => {
  try {
    return new URL(u).host
  } catch {
    return u
  }
}

function statusLine(a: AgentInfo) {
  if (a.provider === "local") return a.webhook.url ? `Running on your computer · ${host(a.webhook.url)}` : "Needs your agent's local address"
  if (a.provider === "webhook") return a.webhook.url ? `Running on your own agent · ${host(a.webhook.url)}` : "Needs your agent's web address"
  if (a.house) return "🎁 On the house: unlimited deal checks for this family"
  if (!a.free.offered) return "Plug in your own agent to start checking deals"
  if (a.free.paused) return "Free checks are paused until next month"
  return `🎁 Free weekly check: ${a.free.peopleLeftThisWeek} of ${a.free.peoplePerWeek} people left this week`
}

/**
 * "Agent on my computer": ask the server for a signed request, hand it to the local agent from this
 * browser, and send the reply back. The server never contacts the family's machine.
 */
export async function relayToLocalAgent(listId: string, step: "ping" | "check", recipientId?: string) {
  const prep = await fetch("/api/agent/local", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ listId, recipientId, step: step === "ping" ? "ping" : "prepare" }),
  })
  const p = await prep.json().catch(() => ({}))
  if (!prep.ok) throw new Error(p.error ?? "Couldn't prepare the request")
  let reply: unknown
  try {
    const res = await fetch(p.url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sleighed-timestamp": p.timestamp, "x-sleighed-signature": p.signature },
      body: p.body,
    })
    if (!res.ok) throw new Error(`Your agent answered with an error (HTTP ${res.status}).`)
    reply = await res.json()
  } catch (e) {
    if (e instanceof TypeError) throw new Error(`Couldn't reach your agent at ${p.url}. Is it running on this computer?`)
    throw e
  }
  if (step === "ping") {
    if ((reply as { ok?: boolean })?.ok !== true) throw new Error('Your agent answered, but not with { "ok": true }.')
    return reply as { ok: true; name?: string }
  }
  const imp = await fetch("/api/agent/local", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ listId, recipientId, step: "import", reply }),
  })
  const d = await imp.json().catch(() => ({}))
  if (!imp.ok) throw new Error(d.error ?? "Couldn't save your agent's deals")
  return d as { ok: true; added: number; changes: string[] }
}

/** The family's own deal agent: who it is, what powers it, and the free-tier upsell. Tops Deal checks. */
export function AgentCard() {
  const { agent, isOwner, openAgentSetup, session } = useSleighed()
  if (!agent || session.readOnly) return null
  const onFree = agent.provider === "claude" && !agent.house
  return (
    <Card className="overflow-hidden">
      <div className="candy-stripe h-1.5" />
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-evergreen text-3xl">🧝</div>
          <div className="min-w-0 flex-1">
            <div className="font-heading text-xl font-bold">{agent.name}</div>
            <div className="text-sm text-muted-foreground">
              Your family&apos;s deal elf · {PERSONALITIES.find((p) => p.id === agent.personality)?.label ?? agent.personality}
            </div>
            <div className={cn("mt-1 text-xs font-semibold", agent.ready ? "text-evergreen" : "text-destructive")}>{statusLine(agent)}</div>
          </div>
          {isOwner && (
            <Button variant={agent.ready ? "outline" : "default"} className="font-heading" onClick={openAgentSetup}>
              {agent.ready ? "⚙️ Agent settings" : "🔌 Set up your agent"}
            </Button>
          )}
        </div>
        {onFree && agent.free.offered && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-secondary/60 px-4 py-3 text-sm text-secondary-foreground">
            <span className="flex-1">
              {agent.free.paused ? (
                <>
                  <b>Free checks are taking a nap</b> until next month.
                </>
              ) : (
                <>
                  <b>🎁 Free weekly check:</b> {agent.name} checks up to {agent.free.peoplePerWeek} people a week on us.
                  {agent.free.peopleLeftThisWeek === 0 && <> Next one: {day(agent.free.nextResetAt)}.</>}
                </>
              )}{" "}
              <b>Want to check more deals?</b> Plug in your own agent (ChatGPT, Claude or anything else) for unlimited checks.
            </span>
            {isOwner && (
              <Button size="sm" className="font-heading" onClick={openAgentSetup}>
                Set up your own agent →
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function AgentSetupDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { agent, session, refreshAgent } = useSleighed()
  const [name, setName] = useState("")
  const [personality, setPersonality] = useState("cheeky")
  const [provider, setProvider] = useState<ProviderKind>("claude")
  const [url, setUrl] = useState("")
  const [secret, setSecret] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (open && agent) {
      setName(agent.name)
      setPersonality(agent.personality)
      setProvider(agent.provider)
      setUrl(agent.webhook.url ?? "")
      setSecret(null)
      setTest(null)
      setErr(null)
    }
  }, [open, agent])

  // Suggest the usual local address when switching to "On my computer".
  useEffect(() => {
    if (provider === "local" && !url) setUrl("http://localhost:8787")
  }, [provider]) // eslint-disable-line react-hooks/exhaustive-deps

  async function put(extra: Record<string, unknown>) {
    const res = await fetch("/api/agent/config", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ listId: session.listId, ...extra }),
    })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error ?? "Couldn't save")
    await refreshAgent()
  }

  async function save() {
    setBusy(true)
    setErr(null)
    try {
      await put({ name, personality, provider, ...(provider !== "claude" ? { webhookUrl: url } : {}) })
      onOpenChange(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function revealSecret() {
    if (secret) return setSecret(null)
    setErr(null)
    try {
      if (url.trim() !== (agent?.webhook.url ?? "")) await put({ webhookUrl: url, urlKind: provider })
      const res = await fetch(`/api/agent/config?listId=${encodeURIComponent(session.listId)}&reveal=secret`)
      setSecret((await res.json()).secret ?? null)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  async function testConnection() {
    setTest(null)
    setErr(null)
    try {
      await put({ webhookUrl: url, urlKind: provider })
      if (provider === "local") {
        const t0 = performance.now()
        const r = (await relayToLocalAgent(session.listId, "ping")) as { name?: string }
        setTest({ ok: true, text: `✅ Connected in ${Math.round(performance.now() - t0)} ms${r.name ? ` · it says hi as "${r.name}"` : ""}.` })
      } else {
        const res = await fetch("/api/agent/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ listId: session.listId }) })
        const d = await res.json().catch(() => ({}))
        setTest(res.ok ? { ok: true, text: `✅ Connected in ${d.ms} ms${d.agentSays ? ` · it says hi as "${d.agentSays}"` : ""}.` } : { ok: false, text: d.error ?? "Didn't connect." })
      }
    } catch (e) {
      setTest({ ok: false, text: (e as Error).message })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">🧝 Your family&apos;s deal agent</DialogTitle>
          <DialogDescription>It hunts deals for everyone on your list and writes up what it finds.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
            <Label htmlFor="agent-name">Name</Label>
            <Input id="agent-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jingle" />
          </div>
          <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
            <Label>Personality</Label>
            <div className="flex flex-wrap gap-1">
              {PERSONALITIES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.sample}
                  onClick={() => setPersonality(p.id)}
                  aria-pressed={personality === p.id}
                  className={cn(
                    "rounded-full border-2 px-2.5 py-1 text-xs font-semibold transition-all",
                    personality === p.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="-mt-2 text-xs italic text-muted-foreground">&ldquo;{PERSONALITIES.find((p) => p.id === personality)?.sample}&rdquo;</p>

        <div className="flex flex-col gap-2">
          <Label className="font-heading">What powers {name.trim() || "your agent"}?</Label>
          <div className="grid gap-2 sm:grid-cols-3">
            {BRAINS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setProvider(b.id)}
                aria-pressed={provider === b.id}
                className={cn(
                  "flex flex-col gap-1 rounded-2xl border-2 p-3 text-left transition-all",
                  provider === b.id ? "border-primary bg-primary/10 shadow-sm" : "border-border hover:border-primary/40"
                )}
              >
                <span className="font-heading font-semibold">{b.title}</span>
                <span className="text-xs text-muted-foreground">{b.blurb}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">🔒 Sleighed never asks for your ChatGPT, Claude or other AI keys. Your own agent keeps them.</p>
        </div>

        {provider === "claude" && (
          <div className="rounded-2xl bg-muted/60 p-3 text-sm">
            {agent?.house
              ? "🎁 This family runs on the house: unlimited deal checks, nothing to set up."
              : agent?.free.offered
                ? `Nothing to set up. ${name.trim() || "Your agent"} checks up to ${agent.free.peoplePerWeek} people a week for free. Want more? Pick "On my computer" or "Online".`
                : "Sleighed's agent isn't switched on in this app. Plug in your own agent instead."}
          </div>
        )}

        {provider !== "claude" && (
          <div className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-3">
            <Label htmlFor="k-url" className="font-heading">
              {provider === "local" ? "💻 Your agent's local address" : "🔌 Your agent's web address"}
            </Label>
            <Input
              id="k-url"
              placeholder={provider === "local" ? "http://localhost:8787" : "https://my-agent.example.com/sleighed"}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            {provider === "local" ? (
              <ol className="list-inside list-decimal text-xs text-muted-foreground">
                <li>
                  Download the ready-made agent from the{" "}
                  <a href="/agent-api" target="_blank" className="font-semibold underline">
                    agent guide
                  </a>{" "}
                  (ChatGPT or Claude flavor).
                </li>
                <li>Press <b>Show signing secret</b>, then start it on this computer with your own AI key (the guide has the one command).</li>
                <li>Press <b>Test connection</b>. Deal checks run from this browser while your agent is running.</li>
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground">
                For each person, Sleighed POSTs their profile, budget, stores and existing deals to this address and your agent replies with deals as JSON.{" "}
                <a href="/agent-api" target="_blank" className="font-semibold underline">
                  Read the 2-minute guide
                </a>
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={!url.trim()} onClick={revealSecret}>
                🔐 {secret ? "Hide" : "Show"} signing secret
              </Button>
              <Button size="sm" variant="secondary" disabled={!url.trim()} onClick={testConnection}>
                📡 Test connection
              </Button>
            </div>
            {secret && (
              <div className="flex items-center gap-2 rounded-xl bg-background px-3 py-2 font-mono text-xs">
                <span className="flex-1 break-all">{secret}</span>
                <Button size="xs" variant="outline" onClick={() => navigator.clipboard.writeText(secret)}>
                  Copy
                </Button>
              </div>
            )}
            {test && <p className={cn("text-sm", test.ok ? "text-evergreen" : "text-destructive")}>{test.text}</p>}
            <p className="text-xs text-muted-foreground">Your agent runs on your own accounts, so there&apos;s no weekly limit.</p>
          </div>
        )}

        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter>
          <Button onClick={save} disabled={busy || name.trim().length < 2} className="font-heading">
            {busy ? "Saving…" : "Save agent"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
