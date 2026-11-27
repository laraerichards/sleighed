"use client"

import { useState } from "react"
import type { TrackMode } from "@/lib/types"
import { cn } from "@/lib/utils"
import { post, useSleighed } from "./sleighed-app"

/** The big "track by" switch: dollars per person, or number of gifts per person. Saved for the whole family. */
export function ModeToggle({ size = "sm" }: { size?: "sm" | "md" }) {
  const { mode, session, isOwner, setViewMode } = useSleighed()
  const [pending, setPending] = useState<TrackMode | null>(null)
  const shown = pending ?? mode
  async function pick(next: TrackMode) {
    if (next === mode) return
    // Family members only change their own view; the owner changes it for everyone.
    if (!isOwner) return setViewMode(next)
    setViewMode(null)
    setPending(next)
    try {
      await post("/api/settings", { listId: session.listId, userId: session.userId, mode: next })
    } finally {
      setPending(null)
    }
  }
  return (
    <div role="radiogroup" aria-label="Track by" className="inline-flex shrink-0 rounded-full bg-muted p-0.5">
      {(
        [
          ["budget", "💰 Budget"],
          ["count", "🎁 # of Gifts"],
          ["both", "Both"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          role="radio"
          aria-checked={shown === id}
          onClick={() => pick(id)}
          className={cn(
            "whitespace-nowrap rounded-full font-heading font-semibold transition-all", size === "md" ? "px-4 py-1.5 text-sm" : "px-3 py-0.5 text-xs",
            shown === id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
