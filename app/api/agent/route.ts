import { SAMPLE_LIST } from "@/lib/guard"
import { NextResponse } from "next/server"
import { currentUser } from "@/lib/auth"
import { PERSONALITIES, publicAgent, recordFreeSpend, recordHouseSpend, refundFreeCheck, takeCredential } from "@/lib/agent-config"
import { SearchBusyError, checkRecipient, type AgentPersona } from "@/lib/agent"
import { AgentCallError } from "@/lib/agent-webhook"
import { familyById, isOwner } from "@/lib/membership"
import { getRecipients } from "@/lib/stream-server"

export const maxDuration = 600

// POST { listId, recipientId } — the family's agent (Sleighed's, or their own) checks deals for one
// person. The client loops over people so progress shows up one by one.
export async function POST(req: Request) {
  const me = await currentUser()
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 })
  const { listId, recipientId } = (await req.json()) as { listId?: string; recipientId?: string }
  if (!listId || !recipientId) return NextResponse.json({ error: "listId, recipientId required" }, { status: 400 })
  // The sample family never runs the real agent (its "Ask Jingle" is pretend, in the browser only).
  if (listId === SAMPLE_LIST) return NextResponse.json({ error: "The sample family doesn't run the real agent." }, { status: 403 })
  if (!isOwner(listId, me.id)) return NextResponse.json({ error: "Only the family owner can run deal checks" }, { status: 403 })

  const r = (await getRecipients(listId)).find((x) => x.id === recipientId)
  if (!r) return NextResponse.json({ error: "recipient not found" }, { status: 404 })

  const agent = publicAgent(listId)
  if (agent.provider === "local") {
    return NextResponse.json({ error: "This family's agent runs on your computer; use /api/agent/local.", local: true }, { status: 409 })
  }
  const cred = takeCredential(listId)
  if (!cred) {
    const why =
      agent.provider === "webhook"
        ? `${agent.name} needs your agent's web address. Set it up in Deal checks → Your agent.`
        : agent.free.paused
          ? "Free checks are paused until next month. Want to keep going? Plug in your own agent in Deal checks."
          : agent.free.offered
            ? `That's this week's ${agent.free.peoplePerWeek} free checks. Want to check more deals? Plug in your own agent in Deal checks.`
            : `${agent.name} isn't switched on yet. Plug in your own agent in Deal checks.`
    return NextResponse.json({ error: why, needsKey: true }, { status: 402 })
  }

  const persona: AgentPersona = {
    name: agent.name,
    personality: agent.personality,
    voice: PERSONALITIES[agent.personality]?.voice ?? "friendly",
    provider: cred.kind === "webhook" ? { kind: "webhook", url: cred.url, secret: cred.secret } : { kind: "builtin", budget: cred.source === "free" },
  }
  const fam = familyById(listId)!
  try {
    const result = await checkRecipient(listId, r, persona, { id: fam.id, name: fam.name })
    if (cred.kind === "sleighed") (cred.source === "free" ? recordFreeSpend : recordHouseSpend)(result.costUsd)
    return NextResponse.json({ ok: true, added: result.added, changes: result.changes, newDeals: result.newDeals })
  } catch (e) {
    if (cred.kind === "sleighed" && cred.source === "free") refundFreeCheck(listId)
    if (e instanceof AgentCallError) return NextResponse.json({ error: e.message, needsKey: true }, { status: 502 })
    if (e instanceof SearchBusyError) {
      return NextResponse.json({ error: `Search is busy right now, so ${agent.name} couldn't check ${r.name}.`, searchBusy: true }, { status: 503 })
    }
    console.error(e)
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
