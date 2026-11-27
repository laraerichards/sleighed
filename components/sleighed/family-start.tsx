"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Logo } from "./brand"

/** After sign-up (or from the avatar menu): name a new family, or join one with an invite link. */
export function FamilyStart({
  username,
  onCreated,
  onInvite,
  onPeek,
  onCancel,
}: {
  username: string
  onCreated: (familyId: string) => void
  onInvite: (token: string) => void
  onPeek: () => void
  onCancel?: () => void
}) {
  const [name, setName] = useState("")
  const [link, setLink] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function create(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch("/api/families", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? "Couldn't create that family")
      onCreated(d.family.id)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const inviteToken = (() => {
    try {
      return new URL(link.trim()).searchParams.get("invite")
    } catch {
      return link.trim() && !link.includes("/") ? link.trim() : null
    }
  })()

  return (
    <div className="snow-bg flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-md overflow-hidden">
        <div className="candy-stripe h-2" />
        <CardContent className="flex flex-col gap-5 pt-6">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <h1 className="font-heading text-2xl font-bold leading-tight">Welcome, {username}! 🎄</h1>
              <p className="text-sm text-muted-foreground">Every gift list belongs to a family. Start yours or join one.</p>
            </div>
          </div>

          <form onSubmit={create} className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4">
            <Label htmlFor="fam" className="font-heading text-base">
              Name your family
            </Label>
            <Input id="fam" placeholder="e.g. The Kringle Family" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <p className="text-xs text-muted-foreground">Family names are one of a kind, so add a twist if yours is taken (a city, a year, a pet).</p>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <Button type="submit" disabled={busy || name.trim().length < 2} className="font-heading">
              {busy ? "Hanging the stockings…" : "Start my family →"}
            </Button>
          </form>

          <div className="flex flex-col gap-2 rounded-2xl border-2 border-dashed p-4">
            <Label htmlFor="inv" className="font-heading text-base">
              Got an invite link?
            </Label>
            <div className="flex gap-2">
              <Input id="inv" placeholder="Paste it here" value={link} onChange={(e) => setLink(e.target.value)} />
              <Button variant="outline" disabled={!inviteToken} onClick={() => inviteToken && onInvite(inviteToken)}>
                Join
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <button className="font-semibold text-evergreen underline" onClick={onPeek}>
              🎅 Just snoop on the sample family for now
            </button>
            {onCancel && (
              <button className="text-muted-foreground underline" onClick={onCancel}>
                Cancel
              </button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
