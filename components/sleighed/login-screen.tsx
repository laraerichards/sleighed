"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { AVATARS } from "@/lib/avatars"
import { cn } from "@/lib/utils"
import { Logo, Wordmark } from "./brand"
import { ChristmasAvatar } from "./christmas-avatar"

export interface Session {
  apiKey: string
  userId: string
  userName: string
  avatar: string
  listId: string
  listName: string
  ownerId: string
  isOwner: boolean
  readOnly: boolean
  token: string
  channelId: string
  secretFeedIds?: string[]
  secretChannels?: { id: string; recipientId: string }[]
}

export interface Account {
  id: string
  username: string
  email?: string | null
  avatar: string
  guest?: boolean
}

export type Mode = "signin" | "signup" | "avatar"

/** Sign in or create an account. Accounts are email + password, plus the name your family sees. */
export function AuthScreen({
  onAuthed,
  inviteNote,
  startOn = "signin",
}: {
  onAuthed: (a: Account, isNew?: boolean) => void
  inviteNote?: string | null
  startOn?: Mode
}) {
  const [mode, setMode] = useState<Mode>(startOn)
  const [email, setEmail] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [avatar, setAvatar] = useState<string>("santa")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function call(url: string, body: unknown) {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Something went wrong")
      onAuthed(data.user, url === "/api/auth/signup")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="snow-bg flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm overflow-hidden">
        <div className="candy-stripe h-2" />
        <CardContent className="flex flex-col items-center gap-5 pt-6">
          <Logo size="lg" />
          <Wordmark className="text-center [&>div:first-child]:text-4xl" />
          {inviteNote && (
            <p className="w-full rounded-xl bg-secondary px-3 py-2 text-center text-sm font-semibold text-secondary-foreground">{inviteNote}</p>
          )}

          {mode !== "avatar" && !inviteNote && (
            <div className="flex w-full flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => call("/api/auth/guest", {})}
                className="group flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-evergreen/50 bg-secondary/40 px-4 py-3 text-left transition-all hover:border-evergreen hover:bg-secondary"
              >
                <span className="text-3xl transition-transform group-hover:-rotate-12">🎅</span>
                <span className="flex flex-col">
                  <span className="font-heading text-base font-semibold text-secondary-foreground">Snoop on a sample family</span>
                  <span className="text-xs text-muted-foreground">
                    No account needed. Meet gadget-hoarding Dad and his fire-truck-crazy grandkid.
                  </span>
                </span>
              </button>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                or make it yours
                <span className="h-px flex-1 bg-border" />
              </div>
            </div>
          )}

          {mode !== "avatar" && (
            <div role="tablist" className="grid w-full grid-cols-2 rounded-full bg-muted p-1">
              {(
                [
                  ["signin", "Sign in"],
                  ["signup", "Create account"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => {
                    setMode(id)
                    setError(null)
                  }}
                  className={cn(
                    "rounded-full py-1.5 font-heading text-sm font-semibold transition-all",
                    mode === id ? "bg-background shadow-sm" : "text-muted-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {mode === "signin" && (
            <form
              className="flex w-full flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                call("/api/auth/login", { email, password })
              }}
            >
              <Field id="u" label="Email">
                <Input id="u" type="text" inputMode="email" autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
              </Field>
              <Field id="p" label="Password">
                <Input id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" size="lg" disabled={busy || !email || !password} className="font-heading text-base">
                {busy ? "Warming up the sleigh…" : "Sign in →"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Made your account with a username before? Type it here instead of an email. Forgot your password? Ask your family owner for help.
              </p>
            </form>
          )}

          {mode === "signup" && (
            <form
              className="flex w-full flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("That email doesn't look right.")
                if (password.length < 8) return setError("Password must be at least 8 characters.")
                if (password !== confirm) return setError("Those passwords don't match.")
                setError(null)
                setMode("avatar")
              }}
            >
              <Field id="ne" label="Email">
                <Input id="ne" type="email" autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
              </Field>
              <Field id="nu" label="Your name">
                <Input id="nu" autoComplete="nickname" placeholder="e.g. Jamie, Grandma" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </Field>
              <Field id="np" label="Password (8+ characters)">
                <Input id="np" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
              <Field id="nc" label="Confirm password">
                <Input id="nc" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
              </Field>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" size="lg" disabled={!email.trim() || !username.trim() || !password || !confirm} className="font-heading text-base">
                Next: pick your avatar →
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Your family sees your name, not your email. We never send you email.
              </p>
            </form>
          )}

          {mode === "avatar" && (
            <div className="flex w-full flex-col gap-4">
              <div className="text-center">
                <h2 className="font-heading text-xl font-semibold">Pick your Christmas avatar</h2>
                <p className="text-sm text-muted-foreground">You can change it later from your avatar menu.</p>
              </div>
              <AvatarGrid value={avatar} onChange={setAvatar} />
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setMode("signup")} disabled={busy}>
                  Back
                </Button>
                <Button
                  className="flex-1 font-heading text-base"
                  size="lg"
                  disabled={busy}
                  onClick={() => call("/api/auth/signup", { email, name: username, password, avatar })}
                >
                  {busy ? "Wrapping your account…" : "Create my account 🎄"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function AvatarGrid({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Christmas avatar" className="grid grid-cols-4 gap-2">
      {AVATARS.map((a) => (
        <button
          key={a.id}
          type="button"
          role="radio"
          aria-checked={value === a.id}
          aria-label={a.label}
          title={a.label}
          onClick={() => onChange(a.id)}
          className={cn(
            "flex flex-col items-center gap-1 rounded-2xl border-2 p-2 transition-all",
            value === a.id ? "border-primary bg-primary/10 shadow-sm" : "border-transparent hover:border-border"
          )}
        >
          <ChristmasAvatar id={a.id} size="lg" />
          <span className="text-[11px] font-semibold text-muted-foreground">{a.label}</span>
        </button>
      ))}
    </div>
  )
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}
