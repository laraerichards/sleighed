"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AuthScreen, type Account, type Session } from "@/components/sleighed/login-screen"
import { SleighedApp } from "@/components/sleighed/sleighed-app"
import { FamilyStart } from "@/components/sleighed/family-start"

const LAST_LIST = "sleighed:last-list"
const readLast = () => {
  try {
    return localStorage.getItem(LAST_LIST)
  } catch {
    return null
  }
}
const writeLast = (v: string) => {
  try {
    localStorage.setItem(LAST_LIST, v)
  } catch {}
}

export default function Page() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined) // undefined = still checking
  const [session, setSession] = useState<Session | null>(null)
  const [invite, setInvite] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [authStart, setAuthStart] = useState<"signin" | "signup">("signin")
  const [startingFamily, setStartingFamily] = useState<"needed" | "optional" | null>(null)

  // Restore a signed-in session (httpOnly cookie) and pick up ?invite= / ?list= from shared links.
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    setInvite(qs.get("invite"))
    if (qs.get("list")) writeLast(qs.get("list")!)
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setAccount(d.user ?? null))
      .catch(() => setAccount(null))
  }, [])

  // Only the most recent request may switch families (a slower, older one must not win the race).
  const latest = useRef(0)
  const openList = useCallback(async (list: string | null, inviteToken: string | null = null) => {
    const mine = ++latest.current
    if (list) writeLast(list) // so the "no session yet" effect below asks for the same family
    const qs = new URLSearchParams()
    if (inviteToken) qs.set("invite", inviteToken)
    else if (list) qs.set("list", list)
    const res = await fetch(`/api/token?${qs}`)
    const data = await res.json()
    if (mine !== latest.current) return
    if (!res.ok) {
      if (res.status === 401) return setAccount(null)
      if (res.status === 409 && data.needsFamily) return setStartingFamily("needed")
      setNotice(data.error ?? "Couldn't open that list.")
      if (list || inviteToken) return openList(null) // fall back to your own list
      return
    }
    writeLast(data.listId)
    setStartingFamily(null)
    setSession(data)
    if (inviteToken) {
      setInvite(null)
      setNotice(`🎉 You joined ${data.listName}'s list!`)
    }
    window.history.replaceState(null, "", "/")
  }, [])

  useEffect(() => {
    if (!account || session || startingFamily) return
    openList(readLast(), invite)
  }, [account, session, invite, openList, startingFamily])

  async function signOut(then: "signin" | "signup" = "signin") {
    await fetch("/api/auth/logout", { method: "POST" })
    setAuthStart(then)
    setSession(null)
    setAccount(null)
  }

  if (account === undefined) return null
  if (!account) {
    return (
      <AuthScreen
        key={authStart}
        startOn={authStart}
        onAuthed={(a, isNew) => {
          // Brand-new accounts name their family first (unless they arrived with an invite link).
          if (isNew && !invite) {
            writeLast("")
            setStartingFamily("needed")
          }
          setAccount(a)
        }}
        inviteNote={invite ? "🎁 You've been invited to a family list. Sign in or create an account to join." : null}
      />
    )
  }
  if (startingFamily) {
    return (
      <FamilyStart
        username={account.username}
        onCreated={(id) => {
          setStartingFamily(null)
          setNotice("🎉 Your family is ready! Add the people you're shopping for to get started.")
          openList(id)
        }}
        onInvite={(token) => {
          setStartingFamily(null)
          openList(null, token)
        }}
        onPeek={() => {
          setStartingFamily(null)
          openList("sample")
        }}
        onCancel={startingFamily === "optional" ? () => { setStartingFamily(null); openList(readLast()) } : undefined}
      />
    )
  }
  if (!session) {
    return (
      <div className="snow-bg flex min-h-svh items-center justify-center font-heading text-muted-foreground">
        Checking the list twice…
      </div>
    )
  }
  return (
    <SleighedApp
      key={`${session.userId}:${session.listId}`}
      session={session}
      account={account}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      onAccountChange={(a) => {
        setAccount(a)
        setSession((s) => (s ? { ...s, avatar: a.avatar } : s))
      }}
      onOpenList={(list) => {
        setSession(null)
        openList(list)
      }}
      onSignOut={() => signOut()}
      onCreateAccount={() => signOut("signup")}
      onStartFamily={() => {
        setSession(null)
        setStartingFamily("optional")
      }}
    />
  )
}
