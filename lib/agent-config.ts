import "server-only"
import fs from "node:fs"
import path from "node:path"
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { db } from "./db"
import { newAgentSecret } from "./agent-webhook"

/*
 * Every family gets its own deal agent with a name and personality, and picks its "brain":
 *   sleighed — Sleighed's built-in agent, on the app owner's key. Families owned by an app admin run
 *              unlimited ("on the house"); everyone else gets a free weekly check under a monthly cap.
 *   webhook  — their own agent (any AI, framework or automation tool) running on THEIR accounts,
 *              reached over HTTPS. Sleighed never asks for or stores anyone's AI keys.
 * The only secret here is each webhook's signing secret, which Sleighed creates and shows to the
 * family owner so their agent can verify requests came from Sleighed.
 */
export const PERSONALITIES = {
  cheeky: { label: "🎉 Cheeky", voice: "playful and a little cheeky, with a Christmas pun or emoji where it fits (never at the expense of facts)" },
  straight: { label: "🎯 Straight to the point", voice: "brief and practical: just the facts, no fluff" },
  warm: { label: "🤗 Warm & cozy", voice: "warm, encouraging and gently festive" },
} as const
export type Personality = keyof typeof PERSONALITIES
/**
 * "claude" = Sleighed's built-in agent (name kept for existing rows), "webhook" = their own agent
 * online, "local" = their own agent on their computer, reached through their own browser only.
 */
export type ProviderKind = "claude" | "webhook" | "local"

/*
 * Free tier (runs on the app owner's key): one weekly check per family covering up to N people,
 * and a hard monthly spending cap across ALL free families, tracked from real usage. Tune with env vars.
 */
export const FREE_PEOPLE_PER_WEEK = Number(process.env.SLEIGHED_FREE_PEOPLE_PER_WEEK ?? 3)
export const FREE_BUDGET_USD = Number(process.env.SLEIGHED_FREE_BUDGET_USD ?? 20)

/** Monday of the current week (UTC), e.g. "2026-11-23". */
const weekStart = (now = new Date()) => {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
const nextWeekStart = () => {
  const d = new Date(weekStart() + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + 7)
  return d.toISOString()
}
const thisMonth = () => new Date().toISOString().slice(0, 7)

export function platformSpend() {
  const r = db().prepare("SELECT usd, checks FROM platform_spend WHERE month = ?").get(thisMonth()) as
    | { usd: number; checks: number }
    | undefined
  return { usd: r?.usd ?? 0, checks: r?.checks ?? 0, cap: FREE_BUDGET_USD }
}

/** Families owned by an app admin run on the app's key with no weekly limit ("on the house"). */
export function isHouseFamily(familyId: string) {
  const row = db()
    .prepare("SELECT u.is_admin FROM families f JOIN users u ON u.id = f.owner_id WHERE f.id = ?")
    .get(familyId) as { is_admin: number } | undefined
  return !!row?.is_admin
}

/** House checks are tracked separately so they never use up the free budget for everyone else. */
export function recordHouseSpend(usd: number) {
  db()
    .prepare("INSERT INTO platform_spend (month, house_usd) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET house_usd = house_usd + excluded.house_usd")
    .run(thisMonth(), usd)
}

/** Record what a free check actually cost (from the provider's reported usage). */
export function recordFreeSpend(usd: number) {
  db()
    .prepare("INSERT INTO platform_spend (month, usd, checks) VALUES (?, ?, 1) ON CONFLICT(month) DO UPDATE SET usd = usd + excluded.usd, checks = checks + 1")
    .run(thisMonth(), usd)
}

// AES-256-GCM key kept in data/ (gitignored), created on first use, readable only by this user.
function secretKey() {
  const file = path.join(process.cwd(), "data", "agent-secret.key")
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, randomBytes(32), { mode: 0o600 })
  }
  return fs.readFileSync(file)
}
function encrypt(plain: string) {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", secretKey(), iv)
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()])
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".")
}
function decrypt(blob: string) {
  const [iv, tag, enc] = blob.split(".").map((p) => Buffer.from(p, "base64"))
  const d = createDecipheriv("aes-256-gcm", secretKey(), iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8")
}

interface Row {
  family_id: string
  name: string
  personality: Personality
  provider: string
  free_week: string | null
  free_week_used: number
  webhook_url: string | null
  webhook_secret_enc: string | null
}

const platformKey = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)

function row(familyId: string): Row {
  const d = db()
  d.prepare("INSERT OR IGNORE INTO family_agents (family_id, updated_at) VALUES (?, ?)").run(familyId, Date.now())
  const r = d.prepare("SELECT * FROM family_agents WHERE family_id = ?").get(familyId) as unknown as Row
  // Older rows may say "openai"; ChatGPT now runs as the family's own agent, so fall back to Sleighed's.
  if (r.provider !== "webhook" && r.provider !== "local") r.provider = "claude"
  return r
}

/** What the browser may see. */
export function publicAgent(familyId: string) {
  const r = row(familyId)
  const usedThisWeek = r.free_week === weekStart() ? r.free_week_used : 0
  const budgetLeft = platformSpend().usd < FREE_BUDGET_USD
  const freeAvailable = platformKey() && budgetLeft
  const house = platformKey() && isHouseFamily(familyId)
  return {
    name: r.name,
    personality: r.personality,
    provider: r.provider as ProviderKind,
    house,
    free: {
      offered: platformKey(),
      paused: platformKey() && !budgetLeft,
      peoplePerWeek: FREE_PEOPLE_PER_WEEK,
      peopleLeftThisWeek: freeAvailable ? Math.max(0, FREE_PEOPLE_PER_WEEK - usedThisWeek) : 0,
      nextResetAt: nextWeekStart(),
    },
    webhook: { url: r.webhook_url, hasSecret: !!r.webhook_secret_enc },
    ready:
      r.provider === "webhook" || r.provider === "local"
        ? !!(r.webhook_url && r.webhook_secret_enc)
        : house || (freeAvailable && usedThisWeek < FREE_PEOPLE_PER_WEEK),
  }
}

export function updateAgent(
  familyId: string,
  patch: { name?: string; personality?: Personality; provider?: ProviderKind; webhookUrl?: string | null; regenerateSecret?: boolean }
) {
  const r = row(familyId)
  const d = db()
  const set = (col: string, val: string | null) => d.prepare(`UPDATE family_agents SET ${col} = ? WHERE family_id = ?`).run(val, familyId)
  if (patch.name !== undefined) set("name", patch.name)
  if (patch.personality !== undefined) set("personality", patch.personality)
  if (patch.provider !== undefined) set("provider", patch.provider)
  if (patch.webhookUrl !== undefined) set("webhook_url", patch.webhookUrl)
  // A signing secret is created the first time a webhook is set up (or on request).
  if (patch.regenerateSecret || ((patch.webhookUrl || patch.provider === "webhook" || patch.provider === "local") && !r.webhook_secret_enc)) {
    set("webhook_secret_enc", encrypt(newAgentSecret()))
  }
  d.prepare("UPDATE family_agents SET updated_at = ? WHERE family_id = ?").run(Date.now(), familyId)
}

/** Owner-only: the webhook signing secret, so they can paste it into their agent. */
export function revealWebhookSecret(familyId: string) {
  const r = row(familyId)
  return r.webhook_secret_enc ? decrypt(r.webhook_secret_enc) : null
}

export type Credential =
  | { kind: "sleighed"; source: "free" | "house" } // the app owner's key
  | { kind: "webhook"; url: string; secret: string; source: "own" }

/**
 * What runs this family's next check: their own agent, or Sleighed's agent on the app's key
 * (unlimited for house families, otherwise one of this week's free person-checks, counted here).
 */
export function takeCredential(familyId: string): Credential | null {
  const r = row(familyId)
  if (r.provider === "local") return null // runs in the owner's browser via /api/agent/local
  if (r.provider === "webhook") {
    return r.webhook_url && r.webhook_secret_enc ? { kind: "webhook", url: r.webhook_url, secret: decrypt(r.webhook_secret_enc), source: "own" } : null
  }
  if (!platformKey()) return null
  if (isHouseFamily(familyId)) return { kind: "sleighed", source: "house" }
  if (platformSpend().usd >= FREE_BUDGET_USD) return null
  const week = weekStart()
  const used = r.free_week === week ? r.free_week_used : 0
  if (used >= FREE_PEOPLE_PER_WEEK) return null
  db().prepare("UPDATE family_agents SET free_week = ?, free_week_used = ? WHERE family_id = ?").run(week, used + 1, familyId)
  return { kind: "sleighed", source: "free" }
}

/** Give back a free person-check when the run fails. */
export function refundFreeCheck(familyId: string) {
  db().prepare("UPDATE family_agents SET free_week_used = MAX(0, free_week_used - 1) WHERE family_id = ? AND free_week = ?").run(familyId, weekStart())
}
