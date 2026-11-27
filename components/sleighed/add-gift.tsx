"use client"

import { useEffect, useState } from "react"
import type { ActivityResponse } from "@stream-io/feeds-react-sdk"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { giftSearchUrl, isWebLink, type Deal } from "@/lib/types"
import { post, useSleighed } from "./sleighed-app"

/** "+ Add a gift": an idea the deal finder didn't find, or something already bought elsewhere. */
export function AddGiftDialog({ open, onOpenChange, defaultPerson }: { open: boolean; onOpenChange: (o: boolean) => void; defaultPerson?: string }) {
  const { session, recipients, noteDealsAdded, refreshAccess, addPreviewDeal } = useSleighed()
  // The sample family is look-only: the form works as a preview, and saving invites you to sign up.
  const preview = session.readOnly
  const [person, setPerson] = useState("")
  const [title, setTitle] = useState("")
  const [store, setStore] = useState("")
  const [price, setPrice] = useState("")
  const [url, setUrl] = useState("")
  const [note, setNote] = useState("")
  const [purchased, setPurchased] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    // Sample family: start with example details so visitors can just tap Add.
    const sample = session.readOnly
    setPerson(defaultPerson && defaultPerson !== "all" ? defaultPerson : sample ? (recipients.find((r) => r.id === "mom")?.id ?? recipients[0]?.id ?? "") : "")
    setTitle(sample ? "Fuzzy sherpa slippers" : "")
    setStore(sample ? "Target" : "")
    setPrice(sample ? "19" : "")
    setUrl("")
    setNote(sample ? "Always has cold feet in winter" : "")
    setPurchased(false)
    setErr(null)
  }, [open, defaultPerson]) // eslint-disable-line react-hooks/exhaustive-deps

  const who = recipients.find((r) => r.id === person)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (preview) {
      // Sample family: the gift shows up in this tab only. Nothing is sent or saved.
      const r = recipients.find((x) => x.id === person)
      const priceNum = price ? Math.round(Number(price) * 100) / 100 : null
      addPreviewDeal({
        recipient_id: person,
        recipient_name: r?.name ?? "",
        title: title.trim(),
        retailer: store.trim() || "Any store",
        url: isWebLink(url.trim()) ? url.trim() : giftSearchUrl(title.trim()),
        image_url: null,
        category: "Added by family",
        price: priceNum,
        original_price: null,
        discount_pct: null,
        price_evidence: "manual",
        evidence_note: "",
        delivery: "",
        arrives_by_christmas: "unknown",
        why: note.trim(),
        gift_score: 0,
        checked_at: new Date().toISOString().slice(0, 10),
        status: purchased ? "purchased" : "open",
        purchased_by: purchased ? "You" : null,
        price_paid: purchased ? priceNum : null,
        is_new: true,
        added_by: "you",
        added_by_name: "You",
      } as Deal)
      onOpenChange(false)
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const d = (await post("/api/deals/add", { listId: session.listId, recipientId: person, title, store, price, url, note, purchased })) as {
        deal?: ActivityResponse
      }
      if (d.deal) noteDealsAdded([d.deal])
      void refreshAccess()
      onOpenChange(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">🎁 Add a gift</DialogTitle>
          <DialogDescription>Found something on your own, or already bought it? Add it here so the family knows.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-3">
          <Field label="Who's it for?">
            <Select value={person} onValueChange={(v) => setPerson(String(v ?? ""))}>
              <SelectTrigger className="w-full">
                <SelectValue>{who?.name ?? <span className="text-muted-foreground">Choose…</span>}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {recipients.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="What's the gift?">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Green Toys Fire Truck" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Store (optional)">
              <Input value={store} onChange={(e) => setStore(e.target.value)} placeholder="e.g. Target" />
            </Field>
            <Field label="Price (optional)">
              <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="$" />
            </Field>
          </div>
          <Field label="Link (optional)">
            <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Note (optional)">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Size, color, why it's perfect…" />
          </Field>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-secondary/60 p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-evergreen)]" checked={purchased} onChange={(e) => setPurchased(e.target.checked)} />
            <span>
              <span className="font-semibold">I already bought it</span>
              <span className="block text-xs text-muted-foreground">
                It goes straight to Purchased{who ? ` and counts toward ${who.name}'s budget` : ""}. Leave unchecked to share it as an idea.
              </span>
            </span>
          </label>
          {who?.hidden_from?.length ? <p className="text-xs text-muted-foreground">🤫 {who.name} is a secret person, so this gift stays secret too.</p> : null}
          {err && <p className="text-sm text-destructive">{err}</p>}
          {preview && (
            <p className="rounded-xl border-2 border-dashed px-3 py-2 text-center text-xs text-muted-foreground">
              Sample family: this gift only lives in this tab. Nothing is saved, and it disappears when you refresh.
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={busy || !person || title.trim().length < 2} className="font-heading">
              {busy ? "Adding…" : purchased ? "Add to Purchased 🎉" : "Add gift idea 🎄"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
