"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { avatarById } from "@/lib/avatars"
import { cn } from "@/lib/utils"
import { ChristmasAvatar } from "./christmas-avatar"
import { AvatarGrid, type Account } from "./login-screen"

interface ListRef {
  id: string
  name: string
  own: boolean
}

/** Click your avatar: switch lists, change avatar, change password, sign out. */
export function AccountMenu({
  account,
  currentList,
  onAccountChange,
  onOpenList,
  onSignOut,
  onStartFamily,
  onManage,
  onAgent,
}: {
  account: Account
  currentList: string
  onAccountChange: (a: Account) => void
  onOpenList: (listId: string) => void
  onSignOut: () => void
  onStartFamily: () => void
  onManage?: () => void
  /** Family owners: open the agent setup (Sleighed's agent, your computer, or online). */
  onAgent?: () => void
}) {
  const [lists, setLists] = useState<ListRef[]>([])
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [usernameOpen, setUsernameOpen] = useState(false)
  // Accounts made before email sign-in get asked for an email once per visit.
  const [emailOpen, setEmailOpen] = useState(!account.guest && !account.email)

  useEffect(() => {
    let mounted = true
    fetch("/api/lists")
      .then((r) => r.json())
      .then((d) => mounted && setLists(d.lists ?? []))
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [currentList])

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex items-center gap-2 rounded-full p-1 pr-3 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Account menu"
        >
          <ChristmasAvatar id={account.avatar} />
          <span className="hidden text-left text-xs leading-tight sm:block">
            <span className="block font-semibold">{account.username}</span>
            <span className="block text-muted-foreground">{lists.find((l) => l.id === currentList)?.name ?? "…"}</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              Signed in as <b>{account.username}</b>
              {account.email && <span className="block truncate text-xs font-normal text-muted-foreground">{account.email}</span>}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          {onManage && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onManage} className="font-semibold text-primary">
                👪 Manage family &amp; invite
              </DropdownMenuItem>
              {onAgent && <DropdownMenuItem onClick={onAgent}>🤖 Bring your own agent</DropdownMenuItem>}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Families</DropdownMenuLabel>
            {lists.map((l) => (
              <DropdownMenuItem key={l.id} onClick={() => l.id !== currentList && onOpenList(l.id)}>
                {l.own ? "👑" : l.id === "sample" ? "🎅" : "👪"} {l.name}
                {l.id === currentList && <span className="ml-auto text-xs text-muted-foreground">open</span>}
              </DropdownMenuItem>
            ))}
            {!account.guest && <DropdownMenuItem onClick={onStartFamily}>＋ Start a new family</DropdownMenuItem>}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {!account.guest && (
            <DropdownMenuItem onClick={() => setAvatarOpen(true)}>
              {avatarById(account.avatar).emoji} Change avatar
            </DropdownMenuItem>
          )}
          {!account.guest && <DropdownMenuItem onClick={() => setUsernameOpen(true)}>✏️ Change your name</DropdownMenuItem>}
          {!account.guest && (
            <DropdownMenuItem onClick={() => setEmailOpen(true)} className={cn(!account.email && "font-semibold text-primary")}>
              📧 {account.email ? "Change email" : "Add your email"}
            </DropdownMenuItem>
          )}
          {!account.guest && <DropdownMenuItem onClick={() => setPasswordOpen(true)}>🔑 Change password</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onSignOut}>{account.guest ? "👋 Leave the sample" : "👋 Sign out"}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AvatarDialog open={avatarOpen} onOpenChange={setAvatarOpen} account={account} onSaved={onAccountChange} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
      <UsernameDialog open={usernameOpen} onOpenChange={setUsernameOpen} account={account} onSaved={onAccountChange} />
      <EmailDialog open={emailOpen} onOpenChange={setEmailOpen} account={account} onSaved={onAccountChange} />
    </>
  )
}

function AvatarDialog({
  open,
  onOpenChange,
  account,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  account: Account
  onSaved: (a: Account) => void
}) {
  const [pick, setPick] = useState(account.avatar)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setPick(account.avatar)
      setErr(null)
    }
  }, [open, account.avatar])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading">Pick your Christmas avatar</DialogTitle>
          <DialogDescription>Your family sees it in chat and on gifts you claim.</DialogDescription>
        </DialogHeader>
        <AvatarGrid value={pick} onChange={setPick} />
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter>
          <Button
            disabled={busy || pick === account.avatar}
            onClick={async () => {
              setBusy(true)
              setErr(null)
              const res = await fetch("/api/auth/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ avatar: pick }) })
              const d = await res.json()
              setBusy(false)
              if (!res.ok) return setErr(d.error ?? "Couldn't save")
              onSaved(d.user)
              onOpenChange(false)
            }}
          >
            {busy ? "Saving…" : "Save avatar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    if (open) {
      setCurrent("")
      setNext("")
      setConfirm("")
      setMsg(null)
    }
  }, [open])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading">🔑 Change password</DialogTitle>
          <DialogDescription>You&apos;ll stay signed in here; other devices get signed out.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (next.length < 8) return setMsg({ ok: false, text: "New password must be at least 8 characters." })
            if (next !== confirm) return setMsg({ ok: false, text: "The new passwords don't match." })
            setBusy(true)
            const res = await fetch("/api/auth/password", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ current, next }),
            })
            const d = await res.json()
            setBusy(false)
            if (!res.ok) return setMsg({ ok: false, text: d.error ?? "Couldn't change it" })
            setMsg({ ok: true, text: "Password changed. 🎉" })
            setCurrent("")
            setNext("")
            setConfirm("")
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cur">Current password</Label>
            <Input id="cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new">New password (8+ characters)</Label>
            <Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="con">Confirm new password</Label>
            <Input id="con" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          {msg && <p className={msg.ok ? "text-sm text-evergreen" : "text-sm text-destructive"}>{msg.text}</p>}
          <DialogFooter>
            <Button type="submit" disabled={busy || !current || !next || !confirm}>
              {busy ? "Saving…" : "Change password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function UsernameDialog({
  open,
  onOpenChange,
  account,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  account: Account
  onSaved: (a: Account) => void
}) {
  const [name, setName] = useState(account.username)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setName(account.username)
      setErr(null)
    }
  }, [open, account.username])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading">✏️ Change your name</DialogTitle>
          <DialogDescription>Your family sees it in chats and on gifts you claim. You still sign in with your email.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setErr(null)
            const res = await fetch("/api/auth/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: name }) })
            const d = await res.json()
            setBusy(false)
            if (!res.ok) return setErr(d.error ?? "Couldn't change it")
            onSaved(d.user)
            onOpenChange(false)
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="un">Your name</Label>
            <Input id="un" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter>
            <Button type="submit" disabled={busy || !name.trim() || name.trim() === account.username}>
              {busy ? "Saving…" : "Save name"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Set or change your sign-in email. Never shown to anyone except the owners of families you're in. */
function EmailDialog({
  open,
  onOpenChange,
  account,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  account: Account
  onSaved: (a: Account) => void
}) {
  const [email, setEmail] = useState(account.email ?? "")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const adding = !account.email
  useEffect(() => {
    if (open) {
      setEmail(account.email ?? "")
      setErr(null)
    }
  }, [open, account.email])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading">📧 {adding ? "Add your email" : "Change your email"}</DialogTitle>
          <DialogDescription>
            {adding
              ? "Sleighed now signs in with email. Add yours and use it next time instead of your username. We never send you email."
              : "You'll sign in with the new email. Only owners of your families can see it."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setErr(null)
            const res = await fetch("/api/auth/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })
            const d = await res.json()
            setBusy(false)
            if (!res.ok) return setErr(d.error ?? "Couldn't save it")
            onSaved(d.user)
            onOpenChange(false)
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="em">Email</Label>
            <Input id="em" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter>
            {adding && (
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Later
              </Button>
            )}
            <Button type="submit" disabled={busy || !email.includes("@") || email.trim().toLowerCase() === account.email}>
              {busy ? "Saving…" : "Save email"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
