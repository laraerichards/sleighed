import { NextResponse } from "next/server"
import { currentUser } from "@/lib/auth"
import { isOwner } from "@/lib/membership"
import { listActivities, listAll, stream } from "@/lib/stream-server"
import { TRACK_MODES, type TrackMode } from "@/lib/types"

// POST { listId, userId, mode, people: [{ id, budget, gift_target }] }
// List settings live as a single "settings" activity in recipients:<list>, so every
// family member's app updates live when the owner changes them.
export async function POST(req: Request) {
  const me = await currentUser()
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 })
  const b = (await req.json()) as {
    listId?: string
    userId?: string
    mode?: TrackMode
    people?: { id: string; budget?: number; gift_target?: number }[]
  }
  const { listId, mode, people = [] } = b
  const userId = me.id
  if (!listId) return NextResponse.json({ error: "listId and userId required" }, { status: 400 })
  if (!isOwner(listId, userId)) return NextResponse.json({ error: "Only the family owner can change settings" }, { status: 403 })
  if (mode && !TRACK_MODES.includes(mode)) return NextResponse.json({ error: "mode must be budget, count or both" }, { status: 400 })

  try {
    const c = stream()
    const acts = await listActivities("recipients", listId)

    if (mode) {
      const existing = acts.find((a) => a.type === "settings")
      if (existing) {
        await c.feeds.updateActivityPartial({ id: existing.id, user_id: listId, set: { "custom.mode": mode } })
      } else {
        await c.feeds.addActivity({
          type: "settings",
          feeds: [`recipients:${listId}`],
          user_id: listId,
          text: "List settings",
          custom: { kind: "settings", mode },
        })
      }
    }

    const everyone = await listAll(listId, "recipient")
    for (const p of people) {
      const a = everyone.find((x) => (x.activity.custom as { id?: string })?.id === p.id)?.activity
      if (!a) continue
      const set: Record<string, number> = {}
      if (typeof p.budget === "number" && p.budget >= 0) set["custom.budget"] = p.budget
      if (typeof p.gift_target === "number" && p.gift_target >= 0) set["custom.gift_target"] = Math.round(p.gift_target)
      if (Object.keys(set).length) await c.feeds.updateActivityPartial({ id: a.id, user_id: listId, set })
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error(e)
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
