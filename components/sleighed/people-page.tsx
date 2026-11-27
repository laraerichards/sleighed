"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { giftTarget, tracksBudget, tracksGifts, type Recipient, type TrackMode } from "@/lib/types"
import { cn } from "@/lib/utils"
import { money } from "./brand"
import { post, useSleighed } from "./sleighed-app"
import { SecretFrom, useSecretLabel } from "./wizard"

const MODES: { id: TrackMode; title: string; blurb: string; emoji: string }[] = [
  { id: "budget", emoji: "💰", title: "Budget", blurb: "Dollars per person" },
  { id: "count", emoji: "🎁", title: "# of Gifts", blurb: "Number of gifts per person" },
  { id: "both", emoji: "✨", title: "Both", blurb: "Dollars and gift count" },
]

/** People + settings in one place: how to count, each person's budget/gifts/secrets, and edit/add. */
export function PeoplePage() {
  const { session, recipients, mode, isOwner, refreshAccess, notePeopleSaved, openAddPerson, openEditPerson, setViewMode } = useSleighed()
  const [draftMode, setDraftMode] = useState<TrackMode>(mode)
  const [values, setValues] = useState<Record<string, { budget: string; gifts: string }>>({})
  const [hidden, setHidden] = useState<Record<string, string[]>>({})
  const [secretOpen, setSecretOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Start from what's saved; re-sync when people change underneath us (live feed).
  const saved = useMemo(
    () => ({
      values: Object.fromEntries(recipients.map((r) => [r.id, { budget: r.budget ? String(r.budget) : "", gifts: giftTarget(r) ? String(giftTarget(r)) : "" }])),
      hidden: Object.fromEntries(recipients.map((r) => [r.id, r.hidden_from ?? []])),
    }),
    [recipients]
  )
  useEffect(() => {
    setValues(saved.values)
    setHidden(saved.hidden)
  }, [saved])
  useEffect(() => setDraftMode(mode), [mode])

  const same = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((x) => b.includes(x))
  const dirty =
    draftMode !== mode ||
    recipients.some(
      (r) =>
        values[r.id]?.budget !== saved.values[r.id]?.budget ||
        values[r.id]?.gifts !== saved.values[r.id]?.gifts ||
        !same(hidden[r.id], saved.hidden[r.id])
    )

  const totalBudget = recipients.reduce((s, r) => s + (Number(values[r.id]?.budget) || 0), 0)
  const totalGifts = recipients.reduce((s, r) => s + (Number(values[r.id]?.gifts) || 0), 0)

  async function save() {
    setBusy(true)
    setMsg(null)
    try {
      await post("/api/settings", {
        listId: session.listId,
        mode: draftMode,
        people: recipients.map((r) => ({ id: r.id, budget: Number(values[r.id]?.budget) || 0, gift_target: Number(values[r.id]?.gifts) || 0 })),
      })
      setViewMode(null)
      const changed = recipients.filter((r) => !same(r.hidden_from, hidden[r.id]))
      if (changed.length) {
        await post("/api/recipients", {
          listId: session.listId,
          recipients: changed.map((r) => ({
            ...r,
            budget: Number(values[r.id]?.budget) || 0,
            gift_target: Number(values[r.id]?.gifts) || 0,
            hidden_from: hidden[r.id] ?? [],
          })),
        })
      }
      notePeopleSaved(
        recipients.map((r) => ({
          ...r,
          budget: Number(values[r.id]?.budget) || 0,
          gift_target: Number(values[r.id]?.gifts) || 0,
          hidden_from: hidden[r.id] ?? [],
        }))
      )
      void refreshAccess()
      setSecretOpen(null)
      setMsg({ ok: true, text: "Saved! 🎄" })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  if (!isOwner) {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        {recipients.map((r) => (
          <Card key={r.id}>
            <CardContent className="flex flex-col gap-1">
              <div className="font-heading text-lg font-semibold">{r.name}</div>
              <div className="text-xs text-muted-foreground">{[r.relationship, r.occasion].filter(Boolean).join(" · ")}</div>
              <p className="text-sm">{r.interests}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">People on your list</h2>
          <p className="text-sm text-muted-foreground">
            {recipients.length} {recipients.length === 1 ? "person" : "people"} ·{" "}
            {[tracksBudget(draftMode) && `${money(totalBudget)} budget`, tracksGifts(draftMode) && `${totalGifts} gifts`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button className="font-heading" onClick={openAddPerson}>
          ＋ Add person
        </Button>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="font-heading font-semibold">Count by</h3>
        <div className="grid grid-cols-3 gap-2">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setDraftMode(m.id)}
              aria-pressed={draftMode === m.id}
              className={cn(
                "flex flex-col gap-0.5 rounded-2xl border-2 p-3 text-left transition-all",
                draftMode === m.id ? "border-primary bg-primary/10 shadow-sm" : "border-border bg-card hover:border-primary/40"
              )}
            >
              <span className="font-heading font-semibold">
                {m.emoji} {m.title}
              </span>
              <span className="text-xs text-muted-foreground">{m.blurb}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        {recipients.map((r) => (
          <PersonRow
            key={r.id}
            r={r}
            mode={draftMode}
            value={values[r.id]}
            onValue={(v) => setValues((s) => ({ ...s, [r.id]: v }))}
            hidden={hidden[r.id] ?? []}
            onHidden={(v) => setHidden((h) => ({ ...h, [r.id]: v }))}
            secretOpen={secretOpen === r.id}
            onToggleSecret={() => setSecretOpen((o) => (o === r.id ? null : r.id))}
            onEdit={() => openEditPerson(r)}
          />
        ))}
        <p className="text-xs text-muted-foreground">
          🤫 Keep someone&apos;s gifts secret from a family member: tap their name, or type the email they&apos;ll sign up with if they haven&apos;t joined yet.
        </p>
      </section>

      <div
        className={cn(
          "sticky bottom-4 flex items-center gap-3 rounded-2xl border bg-card/95 p-3 shadow-lg backdrop-blur transition-opacity",
          dirty || msg ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      >
        <span className={cn("flex-1 text-sm", msg && !msg.ok ? "text-destructive" : msg ? "text-evergreen" : "text-muted-foreground")}>
          {msg?.text ?? "You have unsaved changes."}
        </span>
        {dirty && (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setValues(saved.values)
                setHidden(saved.hidden)
                setDraftMode(mode)
                setMsg(null)
              }}
            >
              Undo
            </Button>
            <Button onClick={save} disabled={busy} className="font-heading">
              {busy ? "Saving…" : "Save changes"}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

function PersonRow({
  r,
  mode,
  value,
  onValue,
  hidden,
  onHidden,
  secretOpen,
  onToggleSecret,
  onEdit,
}: {
  r: Recipient
  mode: TrackMode
  value?: { budget: string; gifts: string }
  onValue: (v: { budget: string; gifts: string }) => void
  hidden: string[]
  onHidden: (v: string[]) => void
  secretOpen: boolean
  onToggleSecret: () => void
  onEdit: () => void
}) {
  const secretLabel = useSecretLabel()
  const v = value ?? { budget: "", gifts: "" }
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-heading text-lg text-primary-foreground">
            {r.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-heading text-lg font-semibold leading-tight">{r.name}</div>
            <div className="truncate text-xs text-muted-foreground">
              {[r.relationship, r.occasion].filter(Boolean).join(" · ")}
              {r.interests ? ` · ${r.interests}` : ""}
            </div>
          </div>
          {tracksBudget(mode) && (
            <label className="flex items-center gap-1 text-sm">
              <span className="text-muted-foreground">$</span>
              <Input
                className="w-20 text-right"
                inputMode="decimal"
                aria-label={`${r.name} budget`}
                placeholder="none"
                value={v.budget}
                onChange={(e) => onValue({ ...v, budget: e.target.value.replace(/[^0-9.]/g, "") })}
              />
            </label>
          )}
          {tracksGifts(mode) && (
            <label className="flex items-center gap-1 text-sm">
              <Input
                className="w-14 text-right"
                inputMode="numeric"
                aria-label={`${r.name} number of gifts`}
                placeholder="–"
                value={v.gifts}
                onChange={(e) => onValue({ ...v, gifts: e.target.value.replace(/[^0-9]/g, "") })}
              />
              <span className="text-muted-foreground">gifts</span>
            </label>
          )}
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant={hidden.length ? "default" : "ghost"}
              className={cn(hidden.length && "bg-evergreen text-white hover:bg-evergreen/90")}
              aria-expanded={secretOpen}
              onClick={onToggleSecret}
              title="Keep this person's gifts secret from someone"
            >
              🤫{hidden.length ? ` ${hidden.map(secretLabel).join(", ")}` : ""}
            </Button>
            <Button size="sm" variant="outline" onClick={onEdit} title="Edit interests, stores and details">
              ✏️ Edit
            </Button>
          </div>
        </div>
        {secretOpen && <SecretFrom value={hidden} name={r.name} onChange={onHidden} />}
      </CardContent>
    </Card>
  )
}
