"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ChristmasAvatar } from "./christmas-avatar"
import { useSleighed } from "./sleighed-app"

/** "Manage family": members, invite links, and the family name, all in one place. */
export function ManageFamilyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { session, isOwner, members, refreshAccess } = useSleighed()
  const canManage = isOwner && !session.readOnly

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">👪 Manage {session.listName}</DialogTitle>
          <DialogDescription>
            {canManage ? "Invite people, see who's in, and rename your family." : "Who's in this family."}
          </DialogDescription>
        </DialogHeader>

        {canManage && <AddByEmail />}
        {canManage && <InviteSection open={open} />}

        <section className="flex flex-col gap-2">
          <h3 className="font-heading font-semibold">Members ({members.length})</h3>
          <ul className="flex flex-col gap-1.5">
            {members.map((m) => (
              <MemberRow key={m.id} member={m} canRemove={canManage && m.id !== session.ownerId} onRemoved={() => refreshAccess()} />
            ))}
          </ul>
          {!canManage && (
            <p className="text-sm text-muted-foreground">
              Want someone added? Ask {members.find((m) => m.id === session.ownerId)?.name ?? "the family owner"} for an invite link.
            </p>
          )}
        </section>

        {canManage && <RenameSection />}
        {canManage && <DangerZone onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function AddByEmail() {
  const { session } = useSleighed()
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <form
      className="flex flex-col gap-2 rounded-2xl border-2 border-primary/40 bg-primary/5 p-3"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setMsg(null)
        const res = await fetch("/api/families/invites", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ listId: session.listId, email: name }),
        })
        const d = await res.json()
        setBusy(false)
        if (!res.ok) return setMsg({ ok: false, text: d.error ?? "Couldn't invite them" })
        setMsg({
          ok: true,
          text: d.alreadyIn
            ? `${d.invited} is already in the family.`
            : `🎉 Invited ${d.invited}! Tell them to sign in at ${window.location.host} with that email. They'll see a "Join" button. (Sleighed doesn't send emails.)`,
        })
        setName("")
      }}
    >
      <h3 className="font-heading font-semibold">＋ Invite by email</h3>
      <div className="flex gap-2">
        <Input type="email" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. uncle.joe@gmail.com" aria-label="Email to invite" />
        <Button type="submit" disabled={busy || !name.includes("@")}>
          {busy ? "Inviting…" : "Invite"}
        </Button>
      </div>
      {msg && <p className={msg.ok ? "text-sm text-evergreen" : "text-sm text-destructive"}>{msg.text}</p>}
    </form>
  )
}

function InviteSection({ open }: { open: boolean }) {
  const { session } = useSleighed()
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<"link" | "text" | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function"

  async function makeLink() {
    setBusy(true)
    setErr(null)
    setCopied(null)
    try {
      const res = await fetch("/api/invite", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ listId: session.listId }) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? "Couldn't make a link")
      setLink(`${window.location.origin}/?invite=${d.token}`)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (open && !link) makeLink()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const message = `Join ${session.listName} on Sleighed so we can plan Christmas gifts together 🎄 ${link ?? ""}`

  return (
    <section className="flex flex-col gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 p-3">
      <h3 className="font-heading font-semibold">🔗 No account yet? Send an invite link</h3>
      <p className="text-xs text-muted-foreground">Anyone with this link can make an account and join. It works for 14 days.</p>
      <div className="break-all rounded-xl bg-background px-3 py-2 font-mono text-xs">{busy && !link ? "Making your link…" : (link ?? "—")}</div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" disabled={!link} onClick={() => link && navigator.clipboard.writeText(link).then(() => setCopied("link"))}>
          {copied === "link" ? "✓ Copied!" : "📋 Copy link"}
        </Button>
        {canShare ? (
          <Button size="sm" variant="secondary" disabled={!link} onClick={() => navigator.share({ title: `Join ${session.listName}`, text: message }).catch(() => {})}>
            📤 Share…
          </Button>
        ) : (
          <Button size="sm" variant="secondary" disabled={!link} onClick={() => navigator.clipboard.writeText(message).then(() => setCopied("text"))}>
            {copied === "text" ? "✓ Copied!" : "💬 Copy as a text"}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">🤫 Shopping for someone you&apos;re inviting? Mark their gifts secret on the 🎄 People tab first.</p>
    </section>
  )
}

function MemberRow({
  member,
  canRemove,
  onRemoved,
}: {
  member: { id: string; name: string; avatar?: string | null; email?: string }
  canRemove: boolean
  onRemoved: () => void
}) {
  const { session } = useSleighed()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const isMe = member.id === session.userId
  const canLeave = isMe && member.id !== session.ownerId

  async function remove() {
    setBusy(true)
    setErr(null)
    const res = await fetch("/api/families/members", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ listId: session.listId, userId: member.id }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setErr(d.error ?? "Couldn't do that")
    if (canLeave) {
      try {
        localStorage.removeItem("sleighed:last-list")
      } catch {}
      window.location.reload()
      return
    }
    setConfirm(false)
    onRemoved()
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl bg-muted/50 px-3 py-2">
      <div className="flex items-center gap-3">
        <ChristmasAvatar id={member.avatar} size="sm" />
        <span className="flex-1 font-semibold">
          {member.name}
          {member.id === session.ownerId && <span className="ml-2 text-xs font-normal text-muted-foreground">👑 owner</span>}
          {isMe && member.id !== session.ownerId && <span className="ml-2 text-xs font-normal text-muted-foreground">you</span>}
          {member.email && <span className="block text-xs font-normal text-muted-foreground">{member.email}</span>}
        </span>
        {(canRemove || canLeave) && !confirm && (
          <Button size="xs" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setConfirm(true)}>
            {canLeave ? "Leave family" : "Remove"}
          </Button>
        )}
      </div>
      {confirm && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-destructive/5 px-3 py-2 text-sm">
          <span className="flex-1">
            {canLeave
              ? `Leave ${session.listName}? You'll need a new invite to come back.`
              : `Remove ${member.name}? They'll lose access to the list and every gift chat.`}
          </span>
          <Button size="xs" variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button size="xs" variant="destructive" disabled={busy} onClick={remove}>
            {busy ? "…" : canLeave ? "Yes, leave" : `Yes, remove ${member.name}`}
          </Button>
        </div>
      )}
      {err && <p className="text-xs text-destructive">{err}</p>}
    </li>
  )
}

function RenameSection() {
  const { session } = useSleighed()
  const [name, setName] = useState(session.listName)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        const res = await fetch("/api/families", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ listId: session.listId, name }),
        })
        const d = await res.json()
        setBusy(false)
        if (!res.ok) return setMsg({ ok: false, text: d.error ?? "Couldn't rename" })
        window.location.reload()
      }}
    >
      <h3 className="font-heading font-semibold">Family name</h3>
      <div className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Family name" />
        <Button type="submit" variant="outline" disabled={busy || name.trim() === session.listName || name.trim().length < 2}>
          Rename
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Family names are one of a kind across Sleighed.</p>
      {msg && <p className={msg.ok ? "text-sm text-evergreen" : "text-sm text-destructive"}>{msg.text}</p>}
    </form>
  )
}

/**
 * Deleting a family is deliberately hard: a danger-zone button → an "Are you sure?" box that lists
 * exactly what goes → type the family name → "Delete forever".
 */
function DangerZone({ onClose }: { onClose: () => void }) {
  const { session } = useSleighed()
  const [step, setStep] = useState<"idle" | "sure" | "type">("idle")
  const [counts, setCounts] = useState<{ people: number; deals: number; purchases: number; members: number } | null>(null)
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const matches = typed.trim().toLowerCase() === session.listName.trim().toLowerCase()

  async function begin() {
    setErr(null)
    setTyped("")
    setStep("sure")
    const res = await fetch(`/api/families?listId=${encodeURIComponent(session.listId)}`)
    if (res.ok) setCounts(await res.json())
  }

  async function destroy() {
    setBusy(true)
    setErr(null)
    const res = await fetch("/api/families", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ listId: session.listId, confirmName: typed }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setErr(d.error ?? "Couldn't delete the family")
    try {
      localStorage.removeItem("sleighed:last-list")
    } catch {}
    onClose()
    window.location.reload()
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-destructive/30 p-3">
      <h3 className="font-heading font-semibold text-destructive">⚠️ Danger zone</h3>
      <p className="text-xs text-muted-foreground">Deleting a family removes it for everyone in it. This can&apos;t be undone.</p>
      <Button variant="outline" size="sm" className="self-start border-destructive/40 text-destructive hover:bg-destructive/10" onClick={begin}>
        Delete this family…
      </Button>

      <Dialog open={step !== "idle"} onOpenChange={(o) => !o && setStep("idle")}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl text-destructive">
              {step === "sure" ? "Are you sure?" : "Last check"}
            </DialogTitle>
            <DialogDescription>
              {step === "sure"
                ? `Deleting ${session.listName} permanently removes it for everyone.`
                : `Type the family name to delete it forever.`}
            </DialogDescription>
          </DialogHeader>

          {step === "sure" && (
            <>
              <ul className="flex flex-col gap-1 rounded-xl bg-destructive/5 p-3 text-sm">
                <li>🎄 {counts ? counts.people : "…"} people on the list</li>
                <li>🎁 {counts ? counts.deals : "…"} gift ideas and deals</li>
                <li>✅ {counts ? counts.purchases : "…"} purchase records</li>
                <li>💬 Every gift chat and message</li>
                <li>👪 {counts ? counts.members : "…"} member{counts?.members === 1 ? "" : "s"} lose access</li>
              </ul>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setStep("idle")}>
                  Keep my family
                </Button>
                <Button variant="destructive" onClick={() => setStep("type")}>
                  Yes, I&apos;m sure
                </Button>
              </div>
            </>
          )}

          {step === "type" && (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (matches) destroy()
              }}
            >
              <label className="flex flex-col gap-1.5 text-sm">
                <span>
                  Type <b>{session.listName}</b> to confirm
                </span>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus aria-label="Family name to confirm" />
              </label>
              {err && <p className="text-sm text-destructive">{err}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setStep("idle")}>
                  Cancel
                </Button>
                <Button type="submit" variant="destructive" disabled={!matches || busy}>
                  {busy ? "Deleting…" : "Delete forever"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
