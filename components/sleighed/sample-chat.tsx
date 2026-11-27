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
  // Gifts for a secret person get a secret chat: here, you and Sister plotting Boyfriend's gift.
  const secret = deal?.recipient_id === "boyfriend"
  const other = secret ? "Sister" : "Boyfriend"
  const script: { from: string; text: string; mins: number; reaction?: string }[] = secret
    ? [
        { from: "Sister", text: "Ooh, love this idea 😍 Wait, can he see this?", mins: 18 },
        { from: "You", text: "Nope! It's secret 🤫 He can't see his gifts or this chat", mins: 16, reaction: "🙌" },
        { from: "Sister", text: "Perfect. Want me to check tour dates?", mins: 14 },
        { from: "You", text: "Yes please! Let's surprise him", mins: 12, reaction: "🎁" },
      ]
    : [
        { from: "Boyfriend", text: `Saw this for ${who} 👀 Too much?`, mins: 42 },
        { from: "You", text: `Honestly perfect. ${who} has been using an old one forever`, mins: 38, reaction: "❤️" },
        { from: "Boyfriend", text: "Want to split it? I can order it this weekend", mins: 35 },
        { from: "You", text: "Deal 🙌 I'll tap \"I'll get this\" so nobody else buys it", mins: 31, reaction: "👍" },
      ]
  return (
    <Dialog open={!!activity} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">{secret ? "🤫" : "💬"} {deal?.title ?? "Gift chat"}</DialogTitle>
          <DialogDescription>
            {secret
              ? "A pretend secret chat: Boyfriend can't see his own gifts, so only you and Sister are in it."
              : "A pretend chat between you and Boyfriend, so you can see how gift chats work."}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-3">
          {script.map((m, i) => {
            const mine = m.from === "You"
            return (
              <li key={i} className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
                <ChristmasAvatar id={mine ? "elf" : other === "Sister" ? "mrs-claus" : "reindeer"} size="sm" />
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
