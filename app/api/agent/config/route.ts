import { AuthError, handle, requireUser } from "@/lib/auth"
import { PERSONALITIES, publicAgent, revealWebhookSecret, updateAgent, type Personality, type ProviderKind } from "@/lib/agent-config"
import { AgentCallError, assertSafeAgentUrl } from "@/lib/agent-webhook"
import { SAMPLE_LIST, assertMember, assertOwner } from "@/lib/guard"
import { isOwner } from "@/lib/membership"

// GET ?listId=[&reveal=secret] — this family's agent. The owner can reveal their agent's signing
// secret (created by Sleighed) so they can paste it into their own agent.
export const GET = handle(async (req: Request) => {
  const me = await requireUser()
  const q = new URL(req.url).searchParams
  const listId = q.get("listId") ?? ""
  if (listId !== SAMPLE_LIST) await assertMember(listId, me.id)
  const body: Record<string, unknown> = {
    agent: publicAgent(listId),
    personalities: Object.fromEntries(Object.entries(PERSONALITIES).map(([k, v]) => [k, v.label])),
  }
  if (q.get("reveal") === "secret") {
    if (!isOwner(listId, me.id)) throw new AuthError(403, "Only the family owner can see the agent secret.")
    body.secret = revealWebhookSecret(listId)
  }
  return Response.json(body)
})

// PUT { listId, name?, personality?, provider?: "sleighed" | "webhook", webhookUrl?, regenerateSecret? }
// Sleighed never accepts anyone's AI keys: their own agent keeps its keys on their side.
export const PUT = handle(async (req: Request) => {
  const me = await requireUser()
  const b = (await req.json()) as Record<string, unknown>
  const listId = String(b.listId ?? "")
  if (listId === SAMPLE_LIST) throw new AuthError(403, "The sample family's agent is just for show.")
  assertOwner(listId, me.id)
  if (["apiKey", "openaiKey"].some((k) => k in b)) {
    throw new AuthError(400, "Sleighed doesn't take API keys. Plug in your own agent instead; your keys stay with you.")
  }

  const patch: Parameters<typeof updateAgent>[1] = {}
  if (b.name !== undefined) {
    const name = String(b.name).trim().replace(/\s+/g, " ")
    if (name.length < 2 || name.length > 30) throw new AuthError(400, "Give your agent a name between 2 and 30 characters.")
    patch.name = name
  }
  if (b.personality !== undefined) {
    if (!(String(b.personality) in PERSONALITIES)) throw new AuthError(400, "Pick one of the personalities.")
    patch.personality = b.personality as Personality
  }
  if (b.provider !== undefined) {
    const p = String(b.provider)
    if (!["sleighed", "claude", "webhook", "local"].includes(p)) throw new AuthError(400, "Pick Sleighed's agent or your own agent.")
    patch.provider = (p === "webhook" || p === "local" ? p : "claude") as ProviderKind
  }
  if (b.webhookUrl !== undefined) {
    const url = String(b.webhookUrl).trim()
    // urlKind says how to check the address without switching the family's agent (Show secret / Test).
    const local = (b.urlKind ?? b.provider) === "local"
    if (url && local) {
      // Only the owner's own browser ever calls this, so it must point at their own computer.
      let u: URL
      try {
        u = new URL(url)
      } catch {
        throw new AuthError(400, "That isn't a valid address.")
      }
      if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) throw new AuthError(400, "An agent on your computer lives at http://localhost:<port>.")
      patch.webhookUrl = url
    } else if (url) {
      try {
        await assertSafeAgentUrl(url)
      } catch (e) {
        throw new AuthError(400, e instanceof AgentCallError ? e.message : "That address can't be used.")
      }
      patch.webhookUrl = url
    } else patch.webhookUrl = null
  }
  if (b.regenerateSecret) patch.regenerateSecret = true
  updateAgent(listId, patch)
  return Response.json({ agent: publicAgent(listId) })
})
