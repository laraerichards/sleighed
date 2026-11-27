import { AuthError, handle, requireUser } from "@/lib/auth"
import { publicAgent, revealWebhookSecret } from "@/lib/agent-config"
import { AGENT_API_VERSION, AgentCallError, callAgent } from "@/lib/agent-webhook"
import { assertOwner } from "@/lib/guard"
import { familyById } from "@/lib/membership"

// POST { listId } — "Test connection" for a family's own agent: sends a signed ping and expects
// { "ok": true } back. Costs nothing and touches no deals.
export const POST = handle(async (req: Request) => {
  const me = await requireUser()
  const { listId = "" } = (await req.json()) as { listId?: string }
  assertOwner(listId, me.id)
  const agent = publicAgent(listId)
  if (!agent.webhook.url) throw new AuthError(400, "Add your agent's web address first.")
  const secret = revealWebhookSecret(listId)!
  const started = Date.now()
  try {
    const reply = (await callAgent(agent.webhook.url, secret, {
      version: AGENT_API_VERSION,
      task: "ping",
      agent: { name: agent.name, personality: agent.personality },
      family: { id: listId, name: familyById(listId)?.name },
    })) as { ok?: boolean; name?: string }
    if (reply?.ok !== true) throw new AuthError(502, 'Your agent answered, but not with { "ok": true }. Check the ping handling.')
    return Response.json({ ok: true, ms: Date.now() - started, agentSays: reply.name ?? null })
  } catch (e) {
    if (e instanceof AgentCallError) throw new AuthError(502, e.message)
    throw e
  }
})
