"use client"

import { useState } from "react"
import type { ActivityResponse } from "@stream-io/feeds-react-sdk"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  CheckmarkCircle02Icon,
  Comment01Icon,
  DeliveryTruck01Icon,
  Link01Icon,
  Share08Icon,
  ShoppingCart01Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EVIDENCE_LABEL, dealLink, grinchIndex, giftSearchUrl, isWebLink, notePoints, type Deal } from "@/lib/types"
import { GrinchBadge } from "./grinch-badge"
import { useSecretLabel } from "./wizard"
import { cn } from "@/lib/utils"
import { money } from "./brand"
import { post, useSleighed } from "./sleighed-app"

export function DealCard({ activity, readOnly = false }: { activity: ActivityResponse; readOnly?: boolean }) {
  const { session, isOwner, openChat, members, recipients } = useSleighed()
  const secretLabel = useSecretLabel()
  const d = activity.custom as unknown as Deal
  const nameOf = (id?: string | null) => (id ? (id === session.userId ? "you" : (members.find((m) => m.id === id)?.name ?? id)) : "")
  const manual = d.price_evidence === "manual"
  // "Better deal" sticker for two weeks after a re-check found it cheaper.
  const betterDeal =
    d.better_deal && d.price != null && d.price < d.better_deal.was && Date.now() - new Date(d.better_deal.on).getTime() < 14 * 86400_000
      ? d.better_deal
      : null
  const secretFrom = (recipients.find((r) => r.id === d.recipient_id)?.hidden_from ?? []).map(secretLabel)
  const addedBy = d as Deal & { added_by?: string; added_by_name?: string }
  const g = grinchIndex(d)
  const link = dealLink(d)
  const points = notePoints(d.evidence_note)
  // Each store gets its own button; without a link, it searches for the gift at that store.
  const stores = (d.where_to_buy ?? []).map((w) =>
    isWebLink(w.url)
      ? { ...w, href: w.url.trim(), direct: true }
      : { ...w, href: giftSearchUrl(d.title, { store: w.store, category: d.category, names: [d.recipient_name] }), direct: false }
  )
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [buyOpen, setBuyOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true)
    setErr(null)
    try {
      await post("/api/deals", { action, listId: session.listId, userId: session.userId, activityId: activity.id, ...extra })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const claimedByMe = d.claimed_by === session.userId
  const purchased = d.status === "purchased"

  return (
    <Card className={cn("overflow-hidden transition-shadow hover:shadow-lg", purchased && "opacity-70")}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {d.is_new && <Badge className="bg-gold font-heading text-accent-foreground">✨ New</Badge>}
          {betterDeal && (
            <Badge className="bg-evergreen font-heading text-white" title={`Found cheaper on ${betterDeal.on}`}>
              💸 Better deal · was {money(betterDeal.was)}
            </Badge>
          )}
          <Badge className="bg-primary/10 font-heading text-primary">{d.recipient_name}</Badge>
          {secretFrom.length > 0 && (
            <Badge className="bg-evergreen text-white" title="This gift, its chat and its purchase are hidden from them">
              🤫 hidden from {secretFrom.join(", ")}
            </Badge>
          )}
          <Badge variant="outline">{d.category}</Badge>
          {manual ? (
            <span className="ml-auto text-xs font-semibold text-muted-foreground">
              ✍️ Added by {nameOf(addedBy.added_by) === addedBy.added_by ? (addedBy.added_by_name ?? "family") : nameOf(addedBy.added_by)}
            </span>
          ) : (
            <>
              <GrinchBadge deal={d} />
              <span className="ml-auto font-heading text-sm text-gold" title="Gift score: relevance first, savings second">
                {"★".repeat(Math.round(d.gift_score / 2))}
                <span className="ml-1 text-muted-foreground">{d.gift_score}/10</span>
              </span>
            </>
          )}
        </div>

        <div>
          <h3 className="font-heading text-lg font-semibold leading-tight">{d.title}</h3>
          <p className="text-sm text-muted-foreground">{d.retailer}</p>
        </div>

        <div className="flex items-baseline gap-2">
          {d.price != null ? (
            <span className="font-heading text-2xl font-bold text-primary">{money(d.price)}</span>
          ) : (
            <span className="font-heading text-base font-semibold text-muted-foreground">Price not confirmed</span>
          )}
          {d.original_price != null && d.original_price !== d.price && (
            <span className={cn("text-sm text-muted-foreground", d.price != null && "line-through")}>
              {d.price == null && "List "}
              {money(d.original_price)}
            </span>
          )}
          {g.advertised != null && g.advertised > 0 && <span className="text-sm font-semibold text-evergreen">{g.advertised}% off advertised</span>}
        </div>

        {stores.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Where to buy</div>
            <ul className="flex flex-col divide-y rounded-xl border">
              {stores.map((w, n) => (
                <li key={`${w.store}-${n}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{w.store}</span>
                    {w.note && <span className="block truncate text-xs text-muted-foreground">{w.note}</span>}
                  </span>
                  <span className="shrink-0 font-heading font-bold tabular-nums">{w.price != null ? money(w.price) : "—"}</span>
                  <Button
                    size="xs"
                    variant={n === 0 ? "default" : "outline"}
                    render={<a href={w.href} target="_blank" rel="noreferrer" />}
                    nativeButton={false}
                    title={w.direct ? undefined : "No working link was found, so this searches that store for it"}
                  >
                    {w.direct ? "View deal" : "🔍 Find it"}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!manual && <div className="rounded-xl bg-muted/70 p-3 text-xs leading-relaxed">
          <div className="font-semibold">
            {EVIDENCE_LABEL[d.price_evidence] ?? d.price_evidence}
            {g.trueDiscount != null && (
              <span className={cn("ml-2", g.trueDiscount < 5 ? "text-destructive" : "text-evergreen")}>
                · {g.trueDiscount > 0 ? `${g.trueDiscount}% below` : `${Math.abs(g.trueDiscount)}% above`} typical {money(d.typical_price)}
              </span>
            )}
          </div>
          {points.length > 0 && (
            <ul className="mt-2 flex list-disc flex-col gap-0.5 pl-4 text-muted-foreground">
              {points.map((pt, n) => (
                <li key={n}>{pt}</li>
              ))}
            </ul>
          )}
          {d.evidence_url && (
            <a href={d.evidence_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-muted-foreground underline">
              Price source
            </a>
          )}
          {d.coupon && <div className="mt-2 font-semibold">🏷️ {d.coupon}</div>}
        </div>}

        <p className="text-sm">{d.why}</p>
        {d.safety_note && <p className="text-xs text-muted-foreground">⚠️ {d.safety_note}</p>}
{!(!d.delivery && (!d.arrives_by_christmas || d.arrives_by_christmas === "unknown")) && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <HugeiconsIcon icon={DeliveryTruck01Icon} size={14} className="mt-0.5 shrink-0" />
          <span>
            {d.delivery}
            {d.arrives_by_christmas && d.arrives_by_christmas !== "unknown" && ` · By Christmas: ${d.arrives_by_christmas.replace("order_by:", "order by ")}`}
          </span>
        </p>
        )}

        {(d.claimed_by || purchased) && (
          <div className="rounded-xl border border-dashed border-evergreen/50 bg-secondary/50 px-3 py-2 text-sm font-semibold text-secondary-foreground">
            {purchased
              ? `🎉 Purchased by ${nameOf(d.purchased_by)}${d.price_paid != null ? ` for ${money(d.price_paid)}` : ""}`
              : `🙋 ${claimedByMe ? "You're" : `${nameOf(d.claimed_by)} is`} getting this one`}
          </div>
        )}

        {!readOnly && (
          <div className="flex flex-wrap gap-2 pt-1">
{stores.length === 0 && (
            <Button
              size="sm"
              render={<a href={link.href} target="_blank" rel="noreferrer" />}
              nativeButton={false}
              title={link.direct ? undefined : "The agent didn't find a working link, so this searches for it"}
            >
              <HugeiconsIcon icon={Link01Icon} data-icon="inline-start" />
              {link.direct ? "View deal" : "🔍 Find it"}
            </Button>
            )}
            {!purchased && !d.claimed_by && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => act("claim")}>
                🙋 I&apos;ll get this
              </Button>
            )}
            {!purchased && claimedByMe && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => act("unclaim")}>
                Unclaim
              </Button>
            )}
            {!purchased ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setBuyOpen(true)}>
                <HugeiconsIcon icon={ShoppingCart01Icon} data-icon="inline-start" />
                Mark purchased
              </Button>
            ) : (
              (d.purchased_by === session.userId || isOwner) && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => act("unpurchase")}>
                  Undo purchase
                </Button>
              )
            )}
            <Button size="sm" variant="outline" onClick={() => setShareOpen(true)}>
              <HugeiconsIcon icon={Share08Icon} data-icon="inline-start" />
              Share
            </Button>
            <Button size="sm" variant="ghost" onClick={() => openChat(activity)} title="Chat with your family about this gift">
              <HugeiconsIcon icon={Comment01Icon} data-icon="inline-start" />
              Chat
            </Button>
            {isOwner && !purchased && (
              <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" disabled={busy} onClick={() => act("dismiss")} title="Remove from feed">
                <HugeiconsIcon icon={Cancel01Icon} />
              </Button>
            )}
          </div>
        )}
        {readOnly && (
          <Button size="sm" variant="ghost" className="self-start" onClick={() => openChat(activity)}>
            <HugeiconsIcon icon={Comment01Icon} data-icon="inline-start" />
            Chat
          </Button>
        )}
        {err && <p className="text-xs text-destructive">{err}</p>}
      </CardContent>

      <BuyDialog open={buyOpen} onOpenChange={setBuyOpen} deal={d} onConfirm={(price) => act("purchase", { pricePaid: price })} />
      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} deal={d} activityId={activity.id} onShare={(to, note) => act("share", { shareTo: to, note })} />
    </Card>
  )
}

function BuyDialog({
  open,
  onOpenChange,
  deal,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  deal: Deal
  onConfirm: (price: number | undefined) => void
}) {
  const [price, setPrice] = useState(deal.price != null ? String(deal.price) : "")
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">Mark as purchased 🎉</DialogTitle>
          <DialogDescription>
            {deal.title} for {deal.recipient_name}. It moves to the Purchased feed and counts against their budget.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold" htmlFor="paid">
            What did you pay?
          </label>
          <Input id="paid" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
        </div>
        <DialogFooter>
          <Button
            onClick={() => {
              const n = parseFloat(price)
              onConfirm(Number.isFinite(n) ? n : undefined)
              onOpenChange(false)
            }}
          >
            <HugeiconsIcon icon={CheckmarkCircle02Icon} data-icon="inline-start" />
            Purchased
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ShareDialog({
  open,
  onOpenChange,
  deal,
  activityId,
  onShare,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  deal: Deal
  activityId: string
  onShare: (to: string, note: string) => void
}) {
  const { session, members, recipients } = useSleighed()
  const [to, setTo] = useState("")
  const [note, setNote] = useState("")
  // Never offer people this gift is a secret from (the server double-checks).
  const hidden = recipients.find((r) => r.id === deal.recipient_id)?.hidden_from ?? []
  const isHidden = (m: { id: string; email?: string }) => hidden.includes(m.id) || (!!m.email && hidden.includes(`email:${m.email}`))
  const choices = members.filter((m) => m.id !== session.userId && m.id !== session.listId)
  const allowed = choices.filter((m) => !isHidden(m))
  const keptOut = choices.filter(isHidden)
  const pickedName = members.find((m) => m.id === to)?.name
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">Share this gift idea 💌</DialogTitle>
          <DialogDescription>
            Send {deal.title} to someone in your family. It lands in their Inbox so they can claim it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {allowed.length ? (
            <div className="flex flex-wrap gap-2">
              {allowed.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={to === m.id}
                  onClick={() => setTo(m.id)}
                  className={cn(
                    "rounded-full border-2 px-3 py-1 text-sm font-semibold transition-all",
                    to === m.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/60"
                  )}
                >
                  {m.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
              No one to share with yet. Invite family from 👪 Manage family.
            </p>
          )}
          {keptOut.length > 0 && (
            <p className="text-xs text-muted-foreground">
              🤫 Not shown: {keptOut.map((m) => m.name).join(", ")}. This gift is a secret from them.
            </p>
          )}
          <Textarea placeholder={`Want to go in on this for ${deal.recipient_name}?`} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <DialogFooter>
          <Button
            disabled={!to}
            onClick={() => {
              onShare(to, note.trim())
              onOpenChange(false)
              setTo("")
              setNote("")
            }}
          >
            Send to {pickedName ?? "…"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
