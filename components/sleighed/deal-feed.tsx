"use client"

import { useMemo, useState } from "react"
import type { ActivityResponse } from "@stream-io/feeds-react-sdk"
import { AddGiftDialog } from "./add-gift"
import { pretendFind } from "./sample-finds"
import { HugeiconsIcon } from "@hugeicons/react"
import { Search01Icon, SparklesIcon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { giftTarget, grinchIndex, tracksBudget, tracksGifts, type Deal } from "@/lib/types"
import { cn } from "@/lib/utils"
import { money } from "./brand"
import { DealCard } from "./deal-card"
import { ModeToggle } from "./mode-toggle"
import { relayToLocalAgent } from "./agent-setup"
import { GrinchHelp } from "./grinch-badge"
import { post, useSleighed } from "./sleighed-app"

type Sort = "score" | "price-asc" | "price-desc" | "discount" | "newest"
type StatusFilter = "active" | "open" | "claimed" | "purchased" | "all"

const SORTS: Record<Sort, string> = {
  score: "Best gift first",
  "price-asc": "Price: low → high",
  "price-desc": "Price: high → low",
  discount: "Biggest real discount",
  newest: "Newest finds",
}
const STATUSES: Record<StatusFilter, string> = {
  active: "Still to buy",
  open: "Unclaimed",
  claimed: "Claimed",
  purchased: "Purchased",
  all: "Everything",
}

const PRICE_RANGES = [
  { id: "all", label: "Any price", min: 0, max: Infinity },
  { id: "u15", label: "Under $15", min: 0, max: 15 },
  { id: "15-30", label: "$15–30", min: 15, max: 30 },
  { id: "30-50", label: "$30–50", min: 30, max: 50 },
  { id: "50-100", label: "$50–100", min: 50, max: 100 },
  { id: "100+", label: "$100+", min: 100, max: Infinity },
] as const

export function DealFeed({ onAddPeople }: { onAddPeople: () => void }) {
  const { deals: activities, recipients, session, isOwner, mode, openAddPerson, agent, refreshAgent, openAgentSetup, checks, refreshAccess, noteDealsAdded, addPreviewDeal } = useSleighed()
  const onFreeTier = !!agent && agent.provider === "claude" && !agent.house
  const is_loading = false
  const [person, setPerson] = useState<string>("all")
  const [category, setCategory] = useState<string>("all")
  const [sort, setSort] = useState<Sort>("score")
  const [status, setStatus] = useState<StatusFilter>("active")
  const [q, setQ] = useState("")
  const [hideGrinch, setHideGrinch] = useState(false)
  const [range, setRange] = useState<string>("all")
  const [maxPrice, setMaxPrice] = useState<number | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const [runMsg, setRunMsg] = useState<string | null>(null)
  const [addGiftOpen, setAddGiftOpen] = useState(false)
  const [pretendTurn, setPretendTurn] = useState(0)

  const categories = useMemo(
    () => Array.from(new Set(activities.map((a) => (a.custom as unknown as Deal).category).filter(Boolean))).sort(),
    [activities]
  )

  // Progress: purchased gifts count against each person's budget (dollars) or gift target (count).
  const { spent, bought } = useMemo(() => {
    const spent: Record<string, number> = {}
    const bought: Record<string, number> = {}
    for (const a of activities) {
      const d = a.custom as unknown as Deal
      if (d.status !== "purchased") continue
      spent[d.recipient_id] = (spent[d.recipient_id] ?? 0) + (d.price_paid ?? d.price ?? 0)
      bought[d.recipient_id] = (bought[d.recipient_id] ?? 0) + 1
    }
    return { spent, bought }
  }, [activities])
  const totalBudget = recipients.reduce((s, r) => s + (r.budget || 0), 0)
  const totalSpent = Object.values(spent).reduce((s, n) => s + n, 0)
  const totalGifts = recipients.reduce((s, r) => s + giftTarget(r), 0)
  const totalBought = Object.values(bought).reduce((s, n) => s + n, 0)

  const shown = useMemo(() => {
    const list = activities.filter((a) => {
      const d = a.custom as unknown as Deal
      if (!d?.title) return false
      if (person !== "all" && d.recipient_id !== person) return false
      if (category !== "all" && d.category !== category) return false
      if (status === "active" && d.status === "purchased") return false
      if (status !== "active" && status !== "all" && d.status !== status) return false
      if (hideGrinch && grinchIndex(d).verdict === "inflated") return false
      const r = PRICE_RANGES.find((x) => x.id === range)!
      if (range !== "all" && (d.price == null || d.price < r.min || d.price >= r.max)) return false
      if (maxPrice != null && (d.price == null || d.price > maxPrice)) return false
      if (q && !`${d.title} ${d.retailer} ${d.why} ${d.recipient_name}`.toLowerCase().includes(q.toLowerCase())) return false
      return true
    })
    const price = (d: Deal) => d.price ?? Number.POSITIVE_INFINITY
    const real = (d: Deal) => grinchIndex(d).trueDiscount ?? grinchIndex(d).advertised ?? -999
    return [...list].sort((a, b) => {
      const x = a.custom as unknown as Deal
      const y = b.custom as unknown as Deal
      // Fresh finds (with the New sticker) always go first so you can see what just arrived.
      if (!!x.is_new !== !!y.is_new) return x.is_new ? -1 : 1
      switch (sort) {
        case "price-asc":
          return price(x) - price(y)
        case "price-desc":
          return (y.price ?? -1) - (x.price ?? -1)
        case "discount":
          return real(y) - real(x)
        case "newest":
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        default:
          return y.gift_score - x.gift_score
      }
    })
  }, [activities, person, category, status, hideGrinch, q, sort, range, maxPrice])

  // The slider reaches the biggest of: any deal's price, or anyone's whole budget.
  const priceCeiling = useMemo(
    () =>
      Math.ceil(
        Math.max(50, ...activities.map((a) => (a.custom as unknown as Deal).price ?? 0), ...recipients.map((r) => Number(r.budget) || 0)) / 10
      ) * 10,
    [activities, recipients]
  )

  // Sample family: pretend Jingle. No AI runs and nothing is saved; a made-up find appears with a New sticker.
  async function runPretendAgent() {
    const r = person === "all" ? recipients[pretendTurn % recipients.length] : recipients.find((x) => x.id === person)
    if (!r) return
    setRunMsg(null)
    setRunning(r.name)
    await new Promise((s) => setTimeout(s, 1800))
    const taken = activities.map((a) => (a.custom as unknown as Deal).title)
    const deal = pretendFind(r, taken)
    addPreviewDeal(deal)
    setPretendTurn((t) => t + 1)
    setRunning(null)
    setRunMsg(`Done! ${agent?.name ?? "Jingle"} found 1 new deal for ${r.name}.`)
  }

  async function runAgent() {
    if (session.readOnly) return runPretendAgent()
    // Whoever was checked longest ago goes first (the free weekly check only covers a few people).
    const lastChecked = (id: string) =>
      Math.max(0, ...checks.filter((c) => (c.custom as { recipient_id?: string })?.recipient_id === id).map((c) => new Date(c.created_at).getTime()))
    const targets = (person === "all" ? [...recipients] : recipients.filter((r) => r.id === person)).sort((a, b) => lastChecked(a.id) - lastChecked(b.id))
    setRunMsg(null)
    let added = 0
    for (const r of targets) {
      setRunning(r.name)
      // An agent on the owner's computer is reached from this browser, never from the server.
      if (agent?.provider === "local") {
        try {
          const d = await relayToLocalAgent(session.listId, "check", r.id)
          added += (d as { added?: number }).added ?? 0
          noteDealsAdded((d as { newDeals?: ActivityResponse[] }).newDeals ?? [])
          void refreshAccess() // show this person's new deals now, not after a page refresh
        } catch (e) {
          setRunMsg((e as Error).message)
          break
        }
        continue
      }
      const check = async () => {
        try {
          const res = await fetch("/api/agent", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ listId: session.listId, recipientId: r.id }),
          })
          return { ok: res.ok, d: await res.json().catch(() => null) }
        } catch {
          return { ok: false, d: null } // the connection dropped before an answer came back
        }
      }
      let { ok, d } = await check()
      // Search busy: say so, wait, and try this person once more.
      if (!ok && d?.searchBusy) {
        setRunMsg(`Search is busy. Trying ${r.name} again in 30 seconds…`)
        await new Promise((s) => setTimeout(s, 30_000))
        ;({ ok, d } = await check())
        if (!ok && d?.searchBusy) {
          setRunMsg(`Search is still busy, so ${agent?.name ?? "Jingle"} couldn't check ${r.name}. Try again in a few minutes.`)
          break
        }
        setRunMsg(null)
      }
      if (!ok) {
        // No answer at all means the check was cut off (for example while the app was updating).
        setRunMsg(
          d?.error ?? `The check for ${r.name} was cut off before it finished. This can happen while the app is updating. Try ${r.name} again.`
        )
        if (d?.needsKey) openAgentSetup()
        break
      }
      added += d.added ?? 0
      noteDealsAdded(d.newDeals ?? [])
      void refreshAccess() // show this person's new deals now, not after a page refresh
    }
    setRunning(null)
    refreshAgent().catch(() => {})
    setRunMsg((m) => m ?? `Done! ${agent?.name ?? "Your agent"} added ${added} new deal${added === 1 ? "" : "s"}. See Deal checks for the write-up.`)
  }

  if (recipients.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed p-12 text-center">
        <div className="text-5xl">🎄</div>
        <h2 className="font-heading text-2xl font-semibold">Who are we shopping for?</h2>
        <p className="max-w-md text-muted-foreground">
          {isOwner
            ? "Add the people on your list, what they're into, and which stores to watch. The elves will start hunting deals."
            : "This list doesn't have anyone on it yet. Ask the list owner to add people."}
        </p>
        {isOwner && (
          <Button size="lg" onClick={onAddPeople}>
            Start my list
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <AddGiftDialog open={addGiftOpen} onOpenChange={setAddGiftOpen} defaultPerson={person} />
      {/* Budget strip */}
      <section className="rounded-3xl bg-card p-4 shadow-sm ring-1 ring-border">
        {/* Phones: title + toggle, then the buttons full width. Wider screens: side by side. */}
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-heading text-xl font-semibold leading-none">{mode === "count" ? "Gift check" : mode === "both" ? "Budget & gift check" : "Budget check"}</h2>
              <ModeToggle />
            </div>
            <span className="text-sm text-muted-foreground">
              {[
                tracksBudget(mode) && `${money(totalSpent)} of ${money(totalBudget)} spent · ${money(totalBudget - totalSpent)} left`,
                tracksGifts(mode) && `${totalBought} of ${totalGifts} gifts bought`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
          {(
            <Button size="sm" variant="outline" onClick={() => setAddGiftOpen(true)} title="Add a gift you found or already bought">
              ＋ Add a gift
            </Button>
          )}
          {(
            <Button
              size="sm"
              className="flex-1 sm:flex-none"
              disabled={(!isOwner && !session.readOnly) || !!running}
              onClick={runAgent}
              title={
                session.readOnly
                  ? "Find a deal for this sample family"
                  : !isOwner
                    ? "Only the list owner can run deal checks"
                    : person === "all"
                      ? "Check deals for everyone"
                      : "Check deals for this person"
              }
            >
              <HugeiconsIcon icon={SparklesIcon} data-icon="inline-start" />
              {running
                ? `${agent?.name ?? "Agent"} is checking ${running}…`
                : session.readOnly
                  ? `Ask ${agent?.name ?? "Jingle"}`
                  : onFreeTier
                  ? `Ask ${agent?.name ?? "your agent"} (free weekly check)`
                  : `Ask ${agent?.name ?? "your agent"} to check deals`}
            </Button>
          )}
          </div>
        </div>
        {runMsg && (
          <div className="mb-3 flex flex-col gap-0.5 text-sm">
            <p className="text-evergreen">{runMsg}</p>
            {!running && !session.readOnly && (
              <p className="text-xs text-muted-foreground">
                Just asked {agent?.name ?? "your agent"} and not seeing anything new?{" "}
                <button type="button" className="font-semibold text-primary underline" onClick={() => window.location.reload()}>
                  Refresh the page
                </button>
              </p>
            )}
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(isOwner || session.readOnly) && (
            <button
              onClick={openAddPerson}
              className="flex h-16 shrink-0 items-center gap-1.5 rounded-2xl border-2 border-dashed border-primary/50 px-4 font-heading text-sm font-semibold whitespace-nowrap text-primary transition-all hover:border-primary hover:bg-primary/5"
            >
              <span className="text-base leading-none">＋</span>
              Add person
            </button>
          )}
          <PersonChip active={person === "all"} onClick={() => setPerson("all")} label="Everyone" sub={`${recipients.length} ${recipients.length === 1 ? "person" : "people"}`} />
          {recipients.map((r) => {
            const s = spent[r.id] ?? 0
            const n = bought[r.id] ?? 0
            const target = giftTarget(r)
            const giftPct = target > 0 ? Math.min(100, (n / target) * 100) : 0
            const budgetPct = r.budget ? Math.min(100, (s / r.budget) * 100) : 0
            // In "both" mode the bar follows whichever is closer to done.
            const pct = mode === "count" ? giftPct : mode === "both" ? Math.max(giftPct, budgetPct) : budgetPct
            return (
              <PersonChip
                key={r.id}
                active={person === r.id}
                onClick={() => setPerson(r.id)}
                label={`${r.hidden_from?.length ? "🤫 " : ""}${r.name}`}
                sub={
                  [
                    // Budget and # of gifts are optional per person: show what's set, or what's been bought.
                    tracksBudget(mode) && (r.budget > 0 ? `${money(s)} / ${money(r.budget)}` : s > 0 && `${money(s)} spent`),
                    tracksGifts(mode) && (target > 0 ? `${n}/${target} gift${target === 1 ? "" : "s"}` : n > 0 && `${n} bought`),
                  ]
                    .filter(Boolean)
                    .join(" · ") || (mode === "count" ? "No gift count set" : mode === "both" ? "Nothing set yet" : "No budget set")
                }
                pct={pct}
                over={(tracksGifts(mode) && target > 0 && n > target) || (tracksBudget(mode) && r.budget > 0 && s > r.budget)}
              />
            )
          })}
        </div>
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <HugeiconsIcon icon={Search01Icon} size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search gifts, stores…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={category} onValueChange={(v) => setCategory(String(v))}>
          <SelectTrigger className="w-44">
            <SelectValue>{category === "all" ? "All categories" : category}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger className="w-48">
            <SelectValue>{SORTS[sort]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORTS) as Sort[]).map((k) => (
              <SelectItem key={k} value={k}>
                {SORTS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
          <SelectTrigger className="w-36">
            <SelectValue>{STATUSES[status]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(STATUSES) as StatusFilter[]).map((k) => (
              <SelectItem key={k} value={k}>
                {STATUSES[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1">
          <Button variant={hideGrinch ? "default" : "outline"} size="sm" onClick={() => setHideGrinch((v) => !v)} title="Hide deals whose advertised discount is much bigger than the real one">
          😾 {hideGrinch ? "Grinch alerts hidden" : "Hide Grinch alerts"}
        </Button>
          <GrinchHelp />
        </div>
      </section>

      {/* Price ranges + max-price slider */}
      <section className="-mt-2 flex flex-wrap items-center gap-2">
        {PRICE_RANGES.map((r) => (
          <button
            key={r.id}
            onClick={() => {
              setRange(r.id)
              setMaxPrice(null)
            }}
            className={cn(
              "rounded-full border-2 px-3 py-1 font-heading text-sm font-semibold transition-all",
              range === r.id ? "border-gold bg-gold text-accent-foreground shadow-sm" : "border-border bg-background hover:border-gold"
            )}
          >
            {r.label}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm font-semibold">
          <span className="whitespace-nowrap">Up to {maxPrice == null ? `${money(priceCeiling)}+` : money(maxPrice)}</span>
          <input
            type="range"
            min={5}
            max={priceCeiling}
            step={5}
            value={maxPrice ?? priceCeiling}
            onChange={(e) => {
              const v = Number(e.target.value)
              setRange("all")
              setMaxPrice(v >= priceCeiling ? null : v)
            }}
            className="w-40 accent-primary"
            aria-label="Maximum price"
          />
        </label>
      </section>

      {is_loading && activities.length === 0 ? (
        <p className="text-muted-foreground">Loading deals…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed p-10 text-center text-muted-foreground">
          No deals match these filters yet.{isOwner && " Try running a deal check."}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((a) => (
            <div key={a.id} id={a.id}>
              <DealCard activity={a} readOnly={session.readOnly} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PersonChip({
  label,
  sub,
  active,
  onClick,
  pct,
  over,
}: {
  label: string
  sub?: string
  active: boolean
  onClick: () => void
  pct?: number
  over?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex h-16 min-w-28 shrink-0 flex-col justify-center gap-1 rounded-2xl border-2 px-3 text-left transition-all",
        active ? "border-primary bg-primary text-primary-foreground shadow-md" : "border-border bg-background hover:border-primary/50"
      )}
    >
      <span className="font-heading text-sm font-semibold">{label}</span>
      {sub && <span className={cn("text-xs", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{sub}</span>}
      {pct != null && (
        <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <span className={cn("block h-full rounded-full", over ? "bg-destructive" : "bg-evergreen")} style={{ width: `${pct}%` }} />
        </span>
      )}
    </button>
  )
}
