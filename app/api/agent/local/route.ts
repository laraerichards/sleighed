import { AuthError, handle, requireUser } from "@/lib/auth"
import { PERSONALITIES, publicAgent, revealWebhookSecret } from "@/lib/agent-config"
import { AgentReplyError, importAgentReply, prepareLocalRequest, type AgentPersona } from "@/lib/agent"
import { sign } from "@/lib/agent-webhook"
import { assertOwner } from "@/lib/guard"
import { familyById } from "@/lib/membership"
import { getRecipients } from "@/lib/stream-server"

/*
 * "Agent on my computer". The server never contacts the family's machine:
 *   step "prepare" → returns the signed request; the owner's browser POSTs it to their local agent.
 *   step "import"  → the browser sends the agent's reply back; it's validated and published.
 * The family's AI keys stay inside their own agent; Sleighed never sees them.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireUser()
  const b = (await req.json()) as { listId?: string; recipientId?: string; step?: "ping" | "prepare" | "import"; reply?: unknown }
  const listId = b.listId ?? ""
  assertOwner(listId, me.id)
  const agent = publicAgent(listId)
  if (!agent.webhook.url) throw new AuthError(400, "Add your agent's local address first.")
  if (b.step !== "ping" && agent.provider !== "local") throw new AuthError(400, "Save \"On my computer\" as your agent first.")
  if (b.step === "ping") {
    const body = JSON.stringify({ version: "2026-11-27", task: "ping", agent: { name: agent.name, personality: agent.personality } })
    const ts = String(Math.floor(Date.now() / 1000))
    return Response.json({ url: agent.webhook.url, body, timestamp: ts, signature: sign(revealWebhookSecret(listId)!, ts, body) })
  }
  const r = (await getRecipients(listId)).find((x) => x.id === b.recipientId)
  if (!r) throw new AuthError(404, "recipient not found")
  const fam = familyById(listId)!
  const persona: AgentPersona = {
    name: agent.name,
    personality: agent.personality,
    voice: PERSONALITIES[agent.personality]?.voice ?? "friendly",
    provider: { kind: "webhook", url: agent.webhook.url, secret: "" },
  }

  if (b.step === "prepare") {
    const body = JSON.stringify(await prepareLocalRequest(listId, r, persona, { id: fam.id, name: fam.name }))
    const ts = String(Math.floor(Date.now() / 1000))
    return Response.json({ url: agent.webhook.url, body, timestamp: ts, signature: sign(revealWebhookSecret(listId)!, ts, body) })
  }
  if (b.step === "import") {
    try {
      const result = await importAgentReply(listId, r, persona, { id: fam.id, name: fam.name }, b.reply)
      return Response.json({ ok: true, added: result.added, changes: result.changes, newDeals: result.newDeals })
    } catch (e) {
      if (e instanceof AgentReplyError) throw new AuthError(422, e.message)
      throw e
    }
  }
  throw new AuthError(400, "step must be prepare or import")
})
