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
}: {
  account: Account
  currentList: string
  onAccountChange: (a: Account) => void
  onOpenList: (listId: string) => void
  onSignOut: () => void
  onStartFamily: () => void
  onManage?: () => void
}) {
  const [lists, setLists] = useState<ListRef[]>([])
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [usernameOpen, setUsernameOpen] = useState(false)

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
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          {onManage && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onManage} className="font-semibold text-primary">
                👪 Manage family &amp; invite
              </DropdownMenuItem>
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
          {!account.guest && <DropdownMenuItem onClick={() => setUsernameOpen(true)}>✏️ Change username</DropdownMenuItem>}
          {!account.guest && <DropdownMenuItem onClick={() => setPasswordOpen(true)}>🔑 Change password</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onSignOut}>{account.guest ? "👋 Leave the sample" : "👋 Sign out"}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AvatarDialog open={avatarOpen} onOpenChange={setAvatarOpen} account={account} onSaved={onAccountChange} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
      <UsernameDialog open={usernameOpen} onOpenChange={setUsernameOpen} account={account} onSaved={onAccountChange} />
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
          <DialogTitle className="font-heading">✏️ Change username</DialogTitle>
          <DialogDescription>You&apos;ll sign in with the new one. Your family sees it in chats and on gifts you claim.</DialogDescription>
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
            <Label htmlFor="un">New username</Label>
            <Input id="un" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <p className="text-xs text-muted-foreground">Usernames are one of a kind.</p>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter>
            <Button type="submit" disabled={busy || name.trim().length < 2 || name.trim() === account.username}>
              {busy ? "Saving…" : "Save username"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
