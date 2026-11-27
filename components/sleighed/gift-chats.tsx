"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useFeedActivities, type ActivityResponse } from "@stream-io/feeds-react-sdk"
import { nsToDate } from "stream-chat"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { dealLink, type Deal } from "@/lib/types"
import { cn } from "@/lib/utils"
import { money } from "./brand"
import { post, useSleighed } from "./sleighed-app"

type Item =
  | { kind: "chat"; key: string; at: Date; who: string; text: string; dealId: string; title: string; recipient: string; unread: number }
  | { kind: "share"; key: string; at: Date; who: string; text: string; activity: ActivityResponse | null; deal: Deal & { list_id?: string; deal_activity_id?: string } }

function ago(d: Date) {
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

/** One feed, newest first: "X sent a message about…" and "X sent you a gift idea…". */
export function GiftChats() {
  const { chatClient, session, deals, feeds, openChat, isOwner, openManage, members } = useSleighed()
  const { activities: shares = [] } = useFeedActivities(feeds.shared)
  const [chats, setChats] = useState<Item[] | null>(null)

  const load = useCallback(async () => {
    if (!chatClient) return
    const res = await chatClient.queryChannels({
      filter_conditions: {
        type: "messaging",
        members: { $in: [session.userId] },
        sleighed_list: session.listId,
        kind: "gift",
        last_message_at: { $exists: true },
      } as never,
      sort: [{ field: "last_message_at", direction: -1 }],
      limit: 30,
      message_limit: 1,
      watch: true,
      state: true,
    })
    setChats(
      (res.channels ?? []).flatMap((c) => {
        const d = (c.channel?.custom ?? {}) as Record<string, unknown>
        const m = c.messages?.[c.messages.length - 1]
        if (!m?.created_at) return []
        const mine = c.read?.find((r) => r.user?.id === session.userId)
        return [
          {
            kind: "chat" as const,
            key: c.channel?.cid ?? String(d.deal_activity_id),
            at: nsToDate(m.created_at),
            who: m.user?.id === session.userId ? "You" : (m.user?.name ?? m.user?.id ?? "Someone"),
            text: m.text || (m.attachments?.length ? "📎 shared something" : ""),
            dealId: String(d.deal_activity_id ?? ""),
            title: String(d.name ?? "a gift"),
            recipient: String(d.recipient_name ?? ""),
            unread: mine?.unread_messages ?? 0,
          },
        ]
      })
    )
  }, [chatClient, session.listId, session.userId])

  useEffect(() => {
    if (!chatClient || session.readOnly) return
    let mounted = true
    const timer = setTimeout(() => mounted && load().catch(() => setChats([])), 50)
    const sub = chatClient.on("message.new", () => mounted && load().catch(() => {}))
    return () => {
      mounted = false
      clearTimeout(timer)
      sub.unsubscribe()
    }
  }, [chatClient, load, session.readOnly])

  const items = useMemo<Item[]>(() => {
    if (session.readOnly) return sampleItems(deals)
    const shareItems: Item[] = shares
      .filter((a) => (a.custom as { list_id?: string })?.list_id === session.listId)
      .map((a) => {
        const deal = a.custom as unknown as Deal & { list_id?: string; deal_activity_id?: string }
        return {
          kind: "share" as const,
          key: a.id,
          at: new Date(a.created_at),
          who: a.user?.name ?? a.user?.id ?? "Someone",
          text: a.text ?? "",
          activity: deals.find((x) => x.id === deal.deal_activity_id) ?? null,
          deal,
        }
      })
    return [...(chats ?? []), ...shareItems].sort((a, b) => b.at.getTime() - a.at.getTime())
  }, [chats, shares, deals, session.listId, session.readOnly])

  if (!session.readOnly && chats === null) return <p className="text-muted-foreground">Loading your inbox…</p>

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      {session.readOnly && (
        <p className="rounded-2xl bg-secondary/50 px-4 py-2.5 text-sm text-secondary-foreground">
          🎅 Pretend activity, so you can see how the inbox works. In your own family, messages about gifts and ideas people send you show up here.
        </p>
      )}
      {!session.readOnly && isOwner && members.length <= 1 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-secondary/60 px-4 py-3">
          <span className="flex-1 text-sm text-secondary-foreground">
            <b>Your inbox fills up with family.</b> Invite people so you can @mention them and swap gift ideas.
          </span>
          <Button size="sm" className="font-heading" onClick={openManage}>
            👪 Invite family
          </Button>
        </div>
      )}
      {items.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed p-12 text-center text-muted-foreground">
          <div className="mb-2 text-5xl">📬</div>
          Nothing here yet. Tap <b>💬 Chat</b> on any deal to start a conversation, or <b>Share</b> one with family.
        </div>
      ) : (
        items.map((it) => <InboxRow key={it.key} item={it} onOpenChat={openChat} deals={deals} readOnly={session.readOnly} />)
      )}
    </div>
  )
}

function InboxRow({
  item,
  onOpenChat,
  deals,
  readOnly,
}: {
  item: Item
  onOpenChat: (a: ActivityResponse) => void
  deals: ActivityResponse[]
  readOnly: boolean
}) {
  const { session } = useSleighed()
  const [open, setOpen] = useState(false)
  const [claimed, setClaimed] = useState(false)

  if (item.kind === "chat") {
    const activity = deals.find((a) => a.id === item.dealId)
    return (
      <Card className={cn("transition-shadow", activity && "cursor-pointer hover:shadow-md")}>
        <button className="w-full text-left" disabled={!activity} onClick={() => activity && onOpenChat(activity)}>
          <CardContent className="flex items-start gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-xl">💬</div>
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <b>{item.who}</b> {item.who === "You" ? "sent a message" : "sent a message"} about <b>{item.title}</b>
                {item.recipient && <span className="text-muted-foreground"> for {item.recipient}</span>}
              </p>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">&ldquo;{item.text}&rdquo;</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-xs text-muted-foreground">{ago(item.at)}</span>
              {item.unread > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{item.unread} new</span>}
            </div>
          </CardContent>
        </button>
      </Card>
    )
  }

  const d = item.deal
  return (
    <Card>
      <button className="w-full text-left" onClick={() => setOpen((o) => !o)}>
        <CardContent className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-evergreen/15 text-xl">💌</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <b>{item.who}</b> sent you a gift idea: <b>{d.title}</b>
              <span className="text-muted-foreground"> for {d.recipient_name}</span>
            </p>
            {item.text && <p className="mt-0.5 truncate text-sm text-muted-foreground">&ldquo;{item.text}&rdquo;</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="text-xs text-muted-foreground">{ago(item.at)}</span>
            <span className="text-xs font-semibold text-primary">{money(d.price)}</span>
          </div>
        </CardContent>
      </button>
      {open && (
        <CardContent className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" render={<a href={dealLink(d).href} target="_blank" rel="noreferrer" />} nativeButton={false}>
            View deal
          </Button>
          {!readOnly && item.activity && (
            <>
              <Button size="sm" variant="secondary" onClick={() => item.activity && onOpenChat(item.activity)}>
                💬 Chat about it
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={claimed}
                onClick={() =>
                  post("/api/deals", { action: "claim", listId: session.listId, activityId: item.activity!.id })
                    .then(() => setClaimed(true))
                    .catch(() => {})
                }
              >
                {claimed ? "✓ It's yours" : "🙋 I'll get this"}
              </Button>
            </>
          )}
        </CardContent>
      )}
    </Card>
  )
}

/** Look-only sample family: believable pretend activity built from its real deals. */
function sampleItems(deals: ActivityResponse[]): Item[] {
  // Prefer a gift that's still up for grabs, so the chatter matches the cards.
  const pick = (who: string) => {
    const theirs = deals.filter((a) => (a.custom as unknown as Deal).recipient_name === who)
    return theirs.find((a) => (a.custom as unknown as Deal).status !== "purchased") ?? theirs[0]
  }
  const now = Date.now()
  const script: { mins: number; who: string; kind: "chat" | "share"; for: string; text: string }[] = [
    { mins: 12, who: "Sister", kind: "chat", for: "Boyfriend", text: "Perfect. Want me to check tour dates?" },
    { mins: 20, who: "Mom", kind: "chat", for: "Sister", text: "Good, he'd tell her for sure 😅 What's her favorite color?" },
    { mins: 31, who: "You", kind: "chat", for: "Mom", text: "Deal 🙌 I'll tap \"I'll get this\" so nobody else buys it" },
    { mins: 47, who: "Boyfriend", kind: "chat", for: "Brother", text: "Smart. I'll grab the Eevee then" },
    { mins: 63, who: "Mom", kind: "chat", for: "Dad", text: "Ha! Then I'm getting him the cheese curler too" },
    { mins: 120, who: "Brother", kind: "share", for: "Dad", text: "Saw this and thought of Dad's garage" },
  ]
  return script.flatMap((s, i): Item[] => {
    const a = pick(s.for)
    if (!a) return []
    const deal = a.custom as unknown as Deal
    const at = new Date(now - s.mins * 60_000)
    return s.kind === "chat"
      ? [{ kind: "chat" as const, key: `sample-${i}`, at, who: s.who, text: s.text, dealId: a.id, title: deal.title, recipient: deal.recipient_name, unread: i === 0 ? 1 : 0 }]
      : [{ kind: "share" as const, key: `sample-${i}`, at, who: s.who, text: s.text, activity: a, deal }]
  })
}
