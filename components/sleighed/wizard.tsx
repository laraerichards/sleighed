"use client"

import { useEffect, useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { Add01Icon, ArrowLeft01Icon, ArrowRight01Icon, Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { DEFAULT_BUDGET, DEFAULT_GIFTS, RELATIONSHIPS, STORE_OPTIONS, giftTarget, slugify, tracksBudget, tracksGifts, type Recipient } from "@/lib/types"
import { cn } from "@/lib/utils"
import { money } from "./brand"
import { post, useSleighed } from "./sleighed-app"
import { ModeToggle } from "./mode-toggle"
import { nextSamplePerson, pretendFind } from "./sample-finds"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const STEPS = ["Who's on your list?", "What are they into?", "Where should we look?", "Check it twice"] as const
const STEP_TABS = ["👤 Basics", "💡 Interests", "🛍️ Stores", "✅ Review"] as const

const blank = (): Recipient => ({
  id: "",
  name: "",
  relationship: "",
  occasion: "Christmas",
  budget: DEFAULT_BUDGET,
  gift_target: DEFAULT_GIFTS,
  interests: "",
  stores: [],
})

/** addMode: walk through the wizard for one new person only (from the "+ Add person" button). */
export function Wizard({ onDone, addMode = false, edit }: { onDone: () => void; addMode?: boolean; edit?: Recipient }) {
  const single = addMode || !!edit
  const { recipients, session, isOwner, mode, refreshAccess, notePeopleSaved, addPreviewPeople, addPreviewDeal } = useSleighed()
  // Sample family: visitors can try the wizard; the person stays in this tab only.
  const preview = session.readOnly
  const [step, setStep] = useState(0)
  const [people, setPeople] = useState<Recipient[]>(() =>
    edit ? [edit] : session.readOnly && addMode ? [nextSamplePerson(recipients)] : !addMode && recipients.length ? recipients : [blank()]
  )
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // Pick up people that arrive from the feed after first render.
  useEffect(() => {
    if (!single && recipients.length && people.every((p) => !p.name)) setPeople(recipients)
  }, [recipients]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (i: number, patch: Partial<Recipient>) => setPeople((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  const valid = people.filter((p) => p.name.trim())
  const total = valid.reduce((s, p) => s + (Number(p.budget) || 0), 0)

  if (!isOwner && !preview) {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        {recipients.map((r) => (
          <PersonSummary key={r.id} r={r} />
        ))}
      </div>
    )
  }

  // New people get an id that doesn't collide with someone already on the list.
  function uniqueId(name: string) {
    const base = slugify(name) || "person"
    let id = base
    for (let n = 2; recipients.some((r) => r.id === id); n++) id = `${base}-${n}`
    return id
  }

  async function save() {
    setBusy(true)
    setErr(null)
    try {
      const saved = valid.map((p) => ({ ...p, id: p.id || uniqueId(p.name), budget: Number(p.budget) || 0 }))
      if (preview) {
        // Sample family: the person and a couple of sample gifts live in this tab only.
        addPreviewPeople(saved)
        for (const r of saved) {
          const taken: string[] = []
          for (let i = 0; i < 2; i++) {
            const deal = pretendFind(r, taken)
            taken.push(deal.title)
            addPreviewDeal(deal)
          }
        }
        onDone()
        return
      }
      await post("/api/recipients", { listId: session.listId, userId: session.userId, recipients: saved })
      notePeopleSaved(saved)
      void refreshAccess()
      onDone()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {/* Progress */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-sm font-semibold text-muted-foreground">
          {/* Jump straight to any step (handy when editing one thing). */}
          <nav aria-label="Wizard steps" className="flex flex-wrap gap-1.5">
            {STEP_TABS.map((label, n) => (
              <button
                key={label}
                type="button"
                aria-current={n === step ? "step" : undefined}
                disabled={n > 0 && valid.length === 0}
                onClick={() => setStep(n)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-40",
                  n === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </nav>
          <span className={cn(single && "pr-8")}>
            {single
              ? [tracksBudget(mode) && money(Number(people[0]?.budget) || 0), tracksGifts(mode) && `${giftTarget(people[0] ?? {})} gifts`].filter(Boolean).join(" · ")
              : `${valid.length} ${valid.length === 1 ? "person" : "people"} · ${[
                  tracksBudget(mode) && `${money(total)} budget`,
                  tracksGifts(mode) && `${valid.reduce((s, p) => s + giftTarget(p), 0)} gifts`,
                ]
                  .filter(Boolean)
                  .join(" · ")}`}
          </span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-muted">
          <div className="candy-stripe h-full rounded-full transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
        <h2 className="font-heading text-3xl font-bold">{edit && step === 0 ? `Editing ${edit.name}` : addMode && step === 0 ? "Who are we adding?" : STEPS[step]}</h2>
      </div>

      {step === 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3">
            <span className="text-sm font-semibold">Count by</span>
            <ModeToggle size="md" />
            <span className="text-xs text-muted-foreground">Applies to the whole list. Change it any time.</span>
          </div>
          {people.map((p, i) => (
            <Card key={i} className="relative">
              <CardContent className="flex flex-col gap-3">
              {!single && people.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${p.name || "this person"}`}
                  className="absolute right-3 top-3 text-muted-foreground"
                  onClick={() => setPeople((ps) => ps.filter((_, j) => j !== i))}
                >
                  <HugeiconsIcon icon={Delete02Icon} />
                </Button>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Name">
                  <Input value={p.name} placeholder="e.g. Dad" onChange={(e) => update(i, { name: e.target.value })} />
                </Field>
                <Field label="Relationship">
                  <RelationshipPicker value={p.relationship ?? ""} onChange={(relationship) => update(i, { relationship })} />
                </Field>
                <Field label="Occasion">
                  <Input value={p.occasion ?? ""} placeholder="Christmas" onChange={(e) => update(i, { occasion: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Total budget ($)">
                    <Input
                      inputMode="numeric"
                      value={p.budget}
                      aria-describedby={`budget-hint-${i}`}
                      className={cn(!tracksBudget(mode) && "opacity-60")}
                      onChange={(e) => update(i, { budget: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })}
                    />
                    <span id={`budget-hint-${i}`} className="text-xs text-muted-foreground">
                      For all of {p.name.trim() || "their"}{p.name.trim() ? "'s" : ""} gifts combined
                    </span>
                  </Field>
                  <Field label="# of gifts">
                    <Input
                      inputMode="numeric"
                      value={giftTarget(p)}
                      className={cn(!tracksGifts(mode) && "opacity-60")}
                      onChange={(e) => update(i, { gift_target: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
                    />
                  </Field>
                </div>
              </div>
              <SecretFrom value={p.hidden_from ?? []} name={p.name} onChange={(hidden_from) => update(i, { hidden_from })} />
              </CardContent>
            </Card>
          ))}
          {!single && (
            <Button variant="outline" className="self-start" onClick={() => setPeople((ps) => [...ps, blank()])}>
              <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
              Add someone
            </Button>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground">
            The more specific, the better. The agent looks for gifts that combine two or more of these.
          </p>
          {valid.map((p) => {
            const i = people.indexOf(p)
            return (
              <Card key={i}>
                <CardContent className="flex flex-col gap-3">
                  <PersonHeader r={p} />
                  <Field label="Interests & hobbies">
                    <Textarea
                      rows={3}
                      value={p.interests}
                      placeholder="Engineering, tinkering, Broncos, ABBA, cheese, spicy food…"
                      onChange={(e) => update(i, { interests: e.target.value })}
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Gift ideas you already have (optional)">
                      <Textarea rows={2} value={p.gift_ideas ?? ""} placeholder="Thermal camera, cheese curler…" onChange={(e) => update(i, { gift_ideas: e.target.value })} />
                    </Field>
                    <Field label="Avoid (optional)">
                      <Textarea rows={2} value={p.avoid ?? ""} placeholder="Generic dad merch, basic tool sets…" onChange={(e) => update(i, { avoid: e.target.value })} />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:w-1/2">
                    <Field label="Min per gift ($)">
                      <Input inputMode="numeric" value={p.price_min ?? ""} onChange={(e) => update(i, { price_min: Number(e.target.value) || undefined })} />
                    </Field>
                    <Field label="Max per gift ($)">
                      <Input inputMode="numeric" value={p.price_max ?? ""} onChange={(e) => update(i, { price_max: Number(e.target.value) || undefined })} />
                    </Field>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground">Tap the stores to watch for each person. Add your own with &quot;Other&quot;.</p>
          {valid.map((p) => {
            const i = people.indexOf(p)
            return <StorePicker key={i} r={p} onChange={(stores) => update(i, { stores })} onApplyAll={(stores) => setPeople((ps) => ps.map((x) => ({ ...x, stores })))} />
          })}
        </div>
      )}

      {step === 3 && (
        <div className="grid gap-3 md:grid-cols-2">
          {valid.map((p, i) => (
            <PersonSummary key={i} r={p} />
          ))}
        </div>
      )}

      {err && <p className="text-sm text-destructive">{err}</p>}
      {preview && (
        <p className="rounded-xl border-2 border-dashed px-3 py-2 text-center text-xs text-muted-foreground">
          Sample family: anyone you add here only lives in this tab. Nothing is saved, and they disappear when you refresh or leave.
        </p>
      )}

      <div className="flex justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
          <HugeiconsIcon icon={ArrowLeft01Icon} data-icon="inline-start" />
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <div className="flex gap-2">
            {/* Editing one person: save from any step, no need to click through the rest. */}
            {edit && (
              <Button variant="outline" disabled={busy || valid.length === 0} onClick={save} className="font-heading">
                <HugeiconsIcon icon={Tick02Icon} data-icon="inline-start" />
                {busy ? "Saving…" : "Save"}
              </Button>
            )}
            <Button disabled={valid.length === 0} onClick={() => setStep((s) => s + 1)}>
              Next
              <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
            </Button>
          </div>
        ) : (
          <Button disabled={busy || valid.length === 0} onClick={save} className="font-heading">
            <HugeiconsIcon icon={Tick02Icon} data-icon="inline-start" />
            {busy ? "Wrapping up…" : edit ? `Save ${edit.name} 🎄` : addMode ? "Add to my list 🎄" : "Save my list 🎄"}
          </Button>
        )}
      </div>
    </div>
  )
}

const OTHER = "__other"

/** Relationship dropdown with an "Other…" escape hatch for anything not in the list. */
function RelationshipPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = (RELATIONSHIPS as readonly string[]).includes(value)
  const [custom, setCustom] = useState(!known && value !== "")
  const selected = custom ? OTHER : known ? value : ""
  return (
    <div className="flex flex-col gap-2">
      <Select
        value={selected}
        onValueChange={(v) => {
          const next = String(v ?? "")
          if (next === OTHER) {
            setCustom(true)
            onChange("")
          } else {
            setCustom(false)
            onChange(next)
          }
        }}
      >
        <SelectTrigger className="w-full">
          <SelectValue>{custom ? "Other…" : value || <span className="text-muted-foreground">Choose…</span>}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {RELATIONSHIPS.map((r) => (
            <SelectItem key={r} value={r}>
              {r}
            </SelectItem>
          ))}
          <SelectItem value={OTHER}>Other…</SelectItem>
        </SelectContent>
      </Select>
      {custom && <Input autoFocus value={value} placeholder="e.g. Godmother, Neighbor" onChange={(e) => onChange(e.target.value)} />}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** How a "keep secret from" entry reads: a member's name, an invited email, or an old typed name. */
export function useSecretLabel() {
  const { members } = useSleighed()
  return (id: string) => members.find((m) => m.id === id || (!!m.email && id === `email:${m.email}`))?.name ?? id.replace(/^email:/, "")
}

/**
 * "Keep secret from": family members who must never see this person's gifts (e.g. Husband, for
 * Husband's own gifts). Tap a member, or type the email of someone who hasn't joined yet; they're
 * kept out automatically when they sign up with that email.
 */
export function SecretFrom({ value, name, onChange }: { value: string[]; name: string; onChange: (v: string[]) => void }) {
  const { members, session } = useSleighed()
  const label = useSecretLabel()
  const [typed, setTyped] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const others = members.filter((m) => m.id !== session.ownerId)
  const add = (raw: string) => {
    const email = raw.trim().toLowerCase()
    if (!EMAIL_RE.test(email)) return setErr("Type their email, like uncle.joe@gmail.com. Family members can be tapped above.")
    const member = others.find((m) => m.email === email)
    const entry = member?.id ?? `email:${email}`
    if (!value.includes(entry)) onChange([...value, entry])
    setErr(null)
    setTyped("")
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-secondary/50 p-3">
      <div className="flex flex-col gap-0.5">
        <Label className="whitespace-nowrap text-xs font-bold uppercase tracking-wide text-secondary-foreground">🤫 Keep secret from</Label>
        <span className="text-xs text-muted-foreground">They won&apos;t see {name.trim() || "this person"}, their gifts, or what was bought.</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {others.map((m) => {
          const mine = (x: string) => x === m.id || (!!m.email && x === `email:${m.email}`)
          const on = value.some(mine)
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => !mine(x)) : [...value, m.id])}
              className={cn(
                "rounded-full border-2 px-3 py-1 text-sm font-semibold transition-all",
                on ? "border-evergreen bg-evergreen text-white" : "border-border bg-background hover:border-evergreen/60"
              )}
            >
              {on ? "🤫 " : ""}
              {m.name}
            </button>
          )
        })}
        {value
          .filter((id) => !others.some((m) => m.id === id || (!!m.email && id === `email:${m.email}`)))
          .map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onChange(value.filter((x) => x !== id))}
              className="rounded-full border-2 border-evergreen bg-evergreen px-3 py-1 text-sm font-semibold text-white"
              title="Not in the family yet. They'll be kept out when they join with this email."
            >
              🤫 {label(id)} ✕
            </button>
          ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add(typed)
        }}
      >
        <Input
          type="email"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value)
            setErr(null)
          }}
          placeholder={others.length ? "Not in the family yet? Their email" : "Their email, e.g. husband@gmail.com"}
          aria-label="Email of someone to keep this secret from"
        />
        <Button type="submit" variant="outline" disabled={!typed.trim()}>
          Hide
        </Button>
      </form>
      {err && <p className="text-xs text-destructive">{err}</p>}
    </div>
  )
}

function PersonHeader({ r }: { r: Recipient }) {
  const label = useSecretLabel()
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-10 place-items-center rounded-full bg-primary font-heading text-lg text-primary-foreground">{r.name.charAt(0).toUpperCase()}</div>
      <div>
        <div className="font-heading text-lg font-semibold leading-none">
          {r.name}
          {!!r.hidden_from?.length && (
            <span className="ml-2 rounded-full bg-evergreen px-2 py-0.5 align-middle text-xs font-semibold text-white">
              🤫 secret from {r.hidden_from.map(label).join(", ")}
            </span>
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          {[r.relationship, r.occasion, money(r.budget), `${giftTarget(r)} gift${giftTarget(r) === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  )
}

function StorePicker({
  r,
  onChange,
  onApplyAll,
}: {
  r: Recipient
  onChange: (stores: string[]) => void
  onApplyAll: (stores: string[]) => void
}) {
  const [other, setOther] = useState("")
  const custom = r.stores.filter((s) => !(STORE_OPTIONS as readonly string[]).includes(s))
  const toggle = (s: string) => onChange(r.stores.includes(s) ? r.stores.filter((x) => x !== s) : [...r.stores, s])
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <PersonHeader r={r} />
          <Button size="xs" variant="ghost" onClick={() => onApplyAll(r.stores)} disabled={!r.stores.length}>
            Use for everyone
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[...STORE_OPTIONS, ...custom].map((s) => {
            const on = r.stores.includes(s)
            return (
              <button
                key={s}
                onClick={() => toggle(s)}
                aria-pressed={on}
                className={cn(
                  "rounded-full border-2 px-4 py-2 font-heading text-sm font-semibold transition-all active:scale-95",
                  on
                    ? "border-evergreen bg-evergreen text-white shadow-md"
                    : "border-border bg-background hover:-translate-y-0.5 hover:border-evergreen/60"
                )}
              >
                {on ? "✓ " : ""}
                {s}
              </button>
            )
          })}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const v = other.trim()
            if (v && !r.stores.includes(v)) onChange([...r.stores, v])
            setOther("")
          }}
        >
          <Input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Other: a local shop, an Etsy seller, a website…" />
          <Button type="submit" variant="outline" disabled={!other.trim()}>
            Add
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function PersonSummary({ r }: { r: Recipient }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <PersonHeader r={r} />
        <p className="text-sm">
          <span className="font-semibold">Into:</span> {r.interests || "—"}
        </p>
        {r.avoid && (
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold">Avoid:</span> {r.avoid}
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {r.stores.map((s) => (
            <span key={s} className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
              {s}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
