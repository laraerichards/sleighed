"use client"

import type { ActivityResponse } from "@stream-io/feeds-react-sdk"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Deal } from "@/lib/types"
import { cn } from "@/lib/utils"
import { ChristmasAvatar } from "./christmas-avatar"

/** The sample family's gift chats: pretend conversations (nothing is sent). */
export function SampleChatDialog({ activity, onClose, onCreateAccount }: { activity: ActivityResponse | null; onClose: () => void; onCreateAccount?: () => void }) {
  const deal = activity?.custom as unknown as Deal | undefined
  const who = deal?.recipient_name ?? "them"
  // Gifts for a secret person get a secret chat with someone they're hidden from left out.
  const scripts: Record<string, { other: string; avatar: string; note: string; lines: { from: string; text: string; mins: number; reaction?: string }[] }> = {
    boyfriend: {
      other: "Sister",
      avatar: "mrs-claus",
      note: "A pretend secret chat: Boyfriend can't see his own gifts, so only you and Sister are in it.",
      lines: [
        { from: "Sister", text: "Ooh, love this idea 😍 Wait, can he see this?", mins: 18 },
        { from: "You", text: "Nope! It's secret 🤫 He can't see his gifts or this chat", mins: 16, reaction: "🙌" },
        { from: "Sister", text: "Perfect. Want me to check tour dates?", mins: 14 },
        { from: "You", text: "Yes please! Let's surprise him", mins: 12, reaction: "🎁" },
      ],
    },
    dad: {
      other: "Mom",
      avatar: "mrs-claus",
      note: "A pretend secret chat: Dad can't see his own gifts, so only you and Mom are in it.",
      lines: [
        { from: "Mom", text: "Don't let your dad see this one! He'd want it right now 😂", mins: 70 },
        { from: "You", text: "He can't 🤫 Dad's gifts are hidden from him", mins: 66, reaction: "😂" },
        { from: "Mom", text: "Ha! Then I'm getting him the cheese curler too", mins: 63, reaction: "🧀" },
      ],
    },
    brother: {
      other: "Boyfriend",
      avatar: "reindeer",
      note: "A pretend secret chat: Brother's gifts are hidden from Sister, so she can't see this one.",
      lines: [
        { from: "Boyfriend", text: "Is your sister getting him LEGO too? Don't want doubles", mins: 55 },
        { from: "You", text: "She can't see his list 🤫 I'll tell her to pick something else", mins: 50, reaction: "👍" },
        { from: "Boyfriend", text: "Smart. I'll grab the Eevee then", mins: 47 },
      ],
    },
    sister: {
      other: "Mom",
      avatar: "mrs-claus",
      note: "A pretend secret chat: Sister's gifts are hidden from Brother, so he can't see this one.",
      lines: [
        { from: "Mom", text: "I added the pillowcase idea. Can your brother see it?", mins: 25 },
        { from: "You", text: "Nope, Sister's gifts are secret from him 🤫", mins: 22, reaction: "🙏" },
        { from: "Mom", text: "Good, he'd tell her for sure 😅 What's her favorite color?", mins: 20 },
        { from: "You", text: "Sage green 🌿", mins: 18, reaction: "❤️" },
      ],
    },
  }
  const everyday = {
    other: "Boyfriend",
    avatar: "reindeer",
    note: "A pretend chat between you and Boyfriend, so you can see how gift chats work.",
    lines: [
      { from: "Boyfriend", text: `Saw this for ${who} 👀 Too much?`, mins: 42 },
      { from: "You", text: `Honestly perfect. ${who} has been using an old one forever`, mins: 38, reaction: "❤️" },
      { from: "Boyfriend", text: "Want to split it? I can order it this weekend", mins: 35 },
      { from: "You", text: "Deal 🙌 I'll tap \"I'll get this\" so nobody else buys it", mins: 31, reaction: "👍" },
    ],
  }
  const chat = (deal && scripts[deal.recipient_id]) || everyday
  const secret = chat !== everyday
  const script = chat.lines
  return (
    <Dialog open={!!activity} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">{secret ? "🤫" : "💬"} {deal?.title ?? "Gift chat"}</DialogTitle>
          <DialogDescription>
{chat.note}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-3">
          {script.map((m, i) => {
            const mine = m.from === "You"
            return (
              <li key={i} className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
                <ChristmasAvatar id={mine ? "elf" : chat.avatar} size="sm" />
                <div className={cn("flex max-w-[78%] flex-col gap-0.5", mine && "items-end")}>
                  <span className="text-xs text-muted-foreground">
                    {m.from} · {m.mins}m ago
                  </span>
                  <div
                    className={cn(
                      "relative rounded-2xl px-3 py-2 text-sm",
                      mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted"
                    )}
                  >
                    {m.text}
                    {m.reaction && (
                      <span className={cn("absolute -bottom-3 rounded-full bg-background px-1.5 text-xs shadow ring-1 ring-border", mine ? "left-1" : "right-1")}>
                        {m.reaction}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="mt-2 rounded-2xl border-2 border-dashed px-3 py-2.5 text-center text-sm text-muted-foreground">
          This is the sample family, so chat is look-only.{" "}
          {onCreateAccount && (
            <button className="font-semibold text-primary underline" onClick={onCreateAccount}>
              Make your own family
            </button>
          )}{" "}
          to chat for real (with @mentions and 👍 reactions).
        </div>
      </DialogContent>
    </Dialog>
  )
}
