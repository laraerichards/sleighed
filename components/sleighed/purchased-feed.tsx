"use client"

import { Card, CardContent } from "@/components/ui/card"
import { dealLink, type Deal } from "@/lib/types"
import { money } from "./brand"
import { useSecretLabel } from "./wizard"
import { useSleighed } from "./sleighed-app"

export function PurchasedFeed() {
  const { purchases: activities, members, recipients } = useSleighed()
  const secretLabel = useSecretLabel()
  const hiddenFrom = (rid: string) => (recipients.find((r) => r.id === rid)?.hidden_from ?? []).map(secretLabel)
  const total = activities.reduce((s, a) => s + ((a.custom as unknown as Deal).price_paid ?? 0), 0)

  if (activities.length === 0) {
    return (
      <div className="rounded-3xl border-2 border-dashed p-12 text-center text-muted-foreground">
        <div className="mb-2 text-5xl">🛷</div>
        Nothing in the sleigh yet. Mark a deal as purchased and it shows up here for the whole family.
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="font-heading text-lg">
        {activities.length} gift{activities.length === 1 ? "" : "s"} wrapped up · <span className="text-primary">{money(total)}</span> spent
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {activities.map((a) => {
          const d = a.custom as unknown as Deal
          return (
            <Card key={a.id}>
              <CardContent className="flex items-start gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-evergreen text-xl">✅</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-evergreen">
                    For {d.recipient_name}
                    {hiddenFrom(d.recipient_id).length > 0 && (
                      <span className="rounded-full bg-evergreen px-2 py-0.5 font-semibold normal-case tracking-normal text-white">
                        🤫 hidden from {hiddenFrom(d.recipient_id).join(", ")}
                      </span>
                    )}
                  </div>
                  <a href={dealLink(d).href} target="_blank" rel="noreferrer" className="font-heading font-semibold leading-tight hover:underline">
                    {d.title}
                  </a>
                  <div className="text-sm text-muted-foreground">
                    {money(d.price_paid ?? d.price)} at {d.retailer} · bought by {members.find((m) => m.id === d.purchased_by)?.name ?? d.purchased_by} · {new Date(a.created_at).toLocaleDateString()}
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
