"use client"

import { Card, CardContent } from "@/components/ui/card"
import { useSleighed } from "./sleighed-app"
import { AgentCard } from "./agent-setup"

interface Check {
  recipient_name?: string
  added?: number
  changes?: string[]
  checked_at?: string
  source?: string
}

export function ChecksFeed() {
  const { checks: activities } = useSleighed()
  if (activities.length === 0) {
    return (
      <div className="flex flex-col gap-4">
      <AgentCard />
      <div className="rounded-3xl border-2 border-dashed p-12 text-center text-muted-foreground">
        <div className="mb-2 text-5xl">🔎</div>
        No deal checks yet. Every time the agent runs, it logs what it found and any price changes here.
      </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <AgentCard />
      <p className="text-sm text-muted-foreground">
        The agent&apos;s running log: new finds, re-checked prices, and price drops for each person.
      </p>
      {activities.map((a) => {
        const c = (a.custom ?? {}) as Check
        return (
          <Card key={a.id}>
            <CardContent className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-xl">{c.changes?.length ? "📉" : "🧝"}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-heading font-semibold">{c.recipient_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(c.checked_at ?? a.created_at).toLocaleString()} · {c.source === "seed" ? "research sweep" : "agent"}
                  </span>
                </div>
                <p className="text-sm">{a.text}</p>
                {!!c.changes?.length && (
                  <ul className="mt-1 list-inside list-disc text-sm text-evergreen">
                    {c.changes.map((ch) => (
                      <li key={ch}>{ch}</li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
