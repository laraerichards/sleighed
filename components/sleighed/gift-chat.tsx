"use client"

import { useEffect, useState } from "react"
import type { ActivityResponse } from "@stream-io/feeds-react-sdk"
import type { Channel as ChatChannel } from "stream-chat"
import { Channel, Chat, MessageComposer, MessageList } from "stream-chat-react"
import { useTheme } from "next-themes"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { dealLink, type Deal } from "@/lib/types"
import { money } from "./brand"
import { ChristmasAvatar } from "./christmas-avatar"
import { post, useSleighed } from "./sleighed-app"

/** The chat for one gift: only the family members who can see that gift are in it. */
export function GiftChatDialog({ activity, onClose }: { activity: ActivityResponse | null; onClose: () => void }) {
  const { session, chatClient, members, isOwner, openManage } = useSleighed()
  const { resolvedTheme } = useTheme()
  const [channel, setChannel] = useState<ChatChannel | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const deal = activity?.custom as unknown as Deal | undefined

  useEffect(() => {
    if (!activity || !chatClient) return
    let mounted = true
    setChannel(null)
    setErr(null)
    const timer = setTimeout(async () => {
      try {
        const { channelId } = await post("/api/deals/chat", { listId: session.listId, activityId: activity.id })
        const ch = chatClient.channel("messaging", channelId)
        await ch.watch()
        if (mounted) setChannel(ch)
      } catch (e) {
        if (mounted) setErr((e as Error).message)
      }
    }, 50)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [activity, chatClient, session.listId])

  const secret = !!deal && (deal as Deal & { recipient_id: string }).recipient_id !== undefined && isSecret(activity)

  return (
    <Dialog open={!!activity} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[85svh] flex-col gap-3 overflow-hidden p-0 sm:max-w-xl">
        {deal && (
          <div className="border-b px-5 pb-3 pt-5">
            <div className="text-xs font-bold uppercase tracking-wide text-evergreen">
              💬 Chat about a gift for {deal.recipient_name}
            </div>
            <DialogTitle className="mt-1 pr-8 font-heading text-lg leading-tight">{deal.title}</DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-heading font-bold text-primary">{money(deal.price)}</span>
              <span>{deal.retailer}</span>
              <a href={dealLink(deal).href} target="_blank" rel="noreferrer" className="font-semibold underline">
                View deal
              </a>
              {secret && <span className="text-evergreen">🤫 {deal.recipient_name} can&apos;t see this chat</span>}
            </DialogDescription>
          </div>
        )}
        {channel && <ChatMembers channel={channel} />}
        {members.length <= 1 && (
          <div className="mx-5 flex flex-wrap items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-sm text-secondary-foreground">
            <span className="flex-1">
              It&apos;s just you in {session.listName} so far. Invite family to @mention them here.
            </span>
            {isOwner && (
              <button
                className="font-heading font-semibold text-primary underline"
                onClick={() => {
                  onClose()
                  openManage()
                }}
              >
                👪 Invite family
              </button>
            )}
          </div>
        )}
        <div className="sleighed-chat min-h-0 flex-1 px-2 pb-2">
          {err ? (
            <p className="p-4 text-sm text-destructive">{err}</p>
          ) : !channel || !chatClient ? (
            <p className="p-4 text-sm text-muted-foreground">Opening the chat…</p>
          ) : (
            <Chat client={chatClient} theme={resolvedTheme === "dark" ? "str-chat__theme-dark" : "str-chat__theme-light"}>
              <Channel key={channel.cid} channel={channel}>
                <div className="flex h-full flex-col">
                  <MessageList />
                  <MessageComposer />
                </div>
              </Channel>
            </Chat>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function isSecret(activity: ActivityResponse | null) {
  return !!activity?.feeds?.some((f) => f.startsWith("secret:"))
}

/** "In this chat: …" so it's clear who can read along (and who you can @mention). */
function ChatMembers({ channel }: { channel: ChatChannel }) {
  const { session } = useSleighed()
  const people = Object.values(channel.state.members ?? {})
    .map((m) => m.user)
    .filter((u): u is NonNullable<typeof u> => !!u && u.id !== session.listId)
  if (people.length <= 1) return null
  return (
    <div className="flex items-center gap-2 px-5 text-xs text-muted-foreground">
      <span>In this chat:</span>
      <span className="flex -space-x-1.5">
        {people.slice(0, 8).map((u) => (
          <ChristmasAvatar key={u.id} id={(u.custom as { avatar?: string } | undefined)?.avatar ?? (u as { avatar?: string }).avatar} size="sm" className="size-6 text-xs" />
        ))}
      </span>
      <span className="truncate">{people.map((u) => (u.id === session.userId ? "you" : (u.name ?? u.id))).join(", ")}</span>
      <span className="ml-auto shrink-0">type @ to mention</span>
    </div>
  )
}
