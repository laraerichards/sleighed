"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import {
  StreamFeeds,
  useCreateFeedsClient,
  useFeedActivities,
  type ActivityResponse,
  type Feed,
  type FeedsClient,
} from "@stream-io/feeds-react-sdk"
import { StreamChat } from "stream-chat"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { inferTrackMode, normalizeRecipient, type Deal, type Recipient, type TrackMode } from "@/lib/types"
import { Logo, Wordmark } from "./brand"
import type { Account, Session } from "./login-screen"
import { AccountMenu } from "./account-menu"
import { ManageFamilyDialog } from "./invite-dialog"
import { SampleChatDialog } from "./sample-chat"
import { GiftChatDialog } from "./gift-chat"
import { GiftChats } from "./gift-chats"
import { DealFeed } from "./deal-feed"
import { PurchasedFeed } from "./purchased-feed"
import { ChecksFeed } from "./checks-feed"
import { Wizard } from "./wizard"
import { PeoplePage } from "./people-page"
import { AgentSetupDialog, type AgentInfo } from "./agent-setup"

interface Feeds {
  deals: Feed
  purchased: Feed
  checks: Feed
  recipients: Feed
  shared: Feed
}

export interface Member {
  id: string
  name: string
  avatar?: string | null
  /** Only sent to the family owner. */
  email?: string
}

interface Ctx {
  session: Session
  feeds: Feeds
  /** Everyone this viewer may see: the shared list plus any secret people they're allowed in on. */
  recipients: Recipient[]
  deals: ActivityResponse[]
  purchases: ActivityResponse[]
  checks: ActivityResponse[]
  members: Member[]
  isOwner: boolean
  /** How progress is counted: the list's setting, or this viewer's own view if they changed it. */
  mode: TrackMode
  /** Family members can change how *they* view counts without changing the list setting. */
  setViewMode: (m: TrackMode | null) => void
  /** Open the chat for one gift. */
  openChat: (activity: ActivityResponse) => void
  chatClient: StreamChat | null
  /** Re-check which secret feeds/chats this viewer may see (after edits). */
  refreshAccess: () => Promise<void>
  /** Show people you just saved right away, while Stream catches up. */
  notePeopleSaved: (people: Recipient[]) => void
  /** Sample family only: people a visitor adds live in this tab and are never saved. */
  addPreviewPeople: (people: Recipient[]) => void
  /** Sample family only: a gift that lives in this tab (pretend Jingle finds, gifts a visitor adds). */
  addPreviewDeal: (deal: Deal) => void
  /** Show deals the agent just added right away, while Stream catches up. */
  noteDealsAdded: (deals: ActivityResponse[]) => void
  openAddPerson: () => void
  openEditPerson: (r: Recipient) => void
  openManage: () => void
  /** This family's own deal agent (name, personality, key status). */
  agent: AgentInfo | null
  refreshAgent: () => Promise<void>
  openAgentSetup: () => void
  /** Sample family only: send the visitor to make their own account. */
  createAccount: () => void
}

const SleighedCtx = createContext<Ctx | null>(null)
export function useSleighed() {
  const c = useContext(SleighedCtx)
  if (!c) throw new Error("useSleighed outside provider")
  return c
}

export async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`)
  return data
}

interface Access {
  secretFeedIds: string[]
  secretChannels: { id: string; recipientId: string }[]
  members: Member[]
}

export function SleighedApp({
  session,
  account,
  notice,
  onDismissNotice,
  onAccountChange,
  onOpenList,
  onSignOut,
  onCreateAccount,
  onStartFamily,
}: {
  session: Session
  account: Account
  notice: string | null
  onDismissNotice: () => void
  onAccountChange: (a: Account) => void
  onOpenList: (listId: string) => void
  onSignOut: () => void
  onCreateAccount: () => void
  onStartFamily: () => void
}) {
  const client = useCreateFeedsClient({
    apiKey: session.apiKey,
    tokenOrProvider: session.token,
    userData: { id: session.userId, name: session.userName },
  })
  const [feeds, setFeeds] = useState<Feeds | null>(null)
  const [chatClient, setChatClient] = useState<StreamChat | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [agentOpen, setAgentOpen] = useState(false)
  const [pending, setPending] = useState<{ id: string; name: string; invited_by: string | null }[]>([])

  // Invitations by username wait here until you say yes or no.
  useEffect(() => {
    if (account.guest) return
    let mounted = true
    const load = () =>
      fetch("/api/families/invites")
        .then((r) => r.json())
        .then((d) => mounted && setPending(d.invites ?? []))
        .catch(() => {})
    const timer = setTimeout(load, 50)
    window.addEventListener("focus", load)
    return () => {
      mounted = false
      clearTimeout(timer)
      window.removeEventListener("focus", load)
    }
  }, [account.guest])

  async function answerInvite(familyId: string, accept: boolean) {
    const res = await fetch("/api/families/invites", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ familyId, accept }),
    })
    const d = await res.json().catch(() => ({}))
    setPending((p) => p.filter((x) => x.id !== familyId))
    if (accept && res.ok && d.joined) onOpenList(d.joined.id)
  }
  const [access, setAccess] = useState<Access>({
    secretFeedIds: session.secretFeedIds ?? [],
    secretChannels: session.secretChannels ?? [],
    members: [],
  })

  const refreshAccess = useCallback(async () => {
    const res = await fetch(`/api/access?listId=${encodeURIComponent(session.listId)}`)
    if (!res.ok) return
    const next = (await res.json()) as Access
    setAccess((prev) =>
      JSON.stringify(prev) === JSON.stringify(next) ? prev : next
    )
  }, [session.listId, session.userId])

  // Secret people can be added or changed at any time; re-check access on focus and every 45s.
  useEffect(() => {
    let mounted = true
    const tick = () => mounted && refreshAccess().catch(() => {})
    const timer = setTimeout(tick, 50)
    const interval = setInterval(tick, 45_000)
    window.addEventListener("focus", tick)
    return () => {
      mounted = false
      clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener("focus", tick)
    }
  }, [refreshAccess])

  // Stream Chat (same token as Feeds — same Stream app).
  useEffect(() => {
    let mounted = true
    const c = new StreamChat(session.apiKey)
    const timer = setTimeout(async () => {
      if (!mounted) return
      try {
        await c.connectUser({ id: session.userId, name: session.userName }, session.token)
        if (!mounted) {
          await c.disconnectUser()
          return
        }
        setChatClient(c)
      } catch (e) {
        console.error("chat connect failed", e)
      }
    }, 50)
    return () => {
      mounted = false
      clearTimeout(timer)
      setChatClient(null)
      c.disconnectUser().catch(() => {})
    }
  }, [session.apiKey, session.userId, session.userName, session.token])

  useEffect(() => {
    if (!client) return
    let mounted = true
    const timer = setTimeout(async () => {
      if (!mounted) return
      try {
        const f: Feeds = {
          deals: client.feed("deals", session.listId),
          purchased: client.feed("purchased", session.listId),
          checks: client.feed("checks", session.listId),
          recipients: client.feed("recipients", session.listId),
          shared: client.feed("shared", session.userId),
        }
        await Promise.all(Object.values(f).map((feed) => feed.getOrCreate({ watch: true, limit: 100 })))
        if (mounted) setFeeds(f)
      } catch (e) {
        if (mounted) setError((e as Error).message)
      }
    }, 50)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [client, session.listId, session.userId])

  return (
    <div className="snow-bg min-h-svh">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="candy-stripe h-1.5" />
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Logo size="sm" />
          <Wordmark />
          <div className="ml-auto">
            <AccountMenu
              account={account}
              currentList={session.listId}
              onAccountChange={onAccountChange}
              onOpenList={onOpenList}
              onSignOut={onSignOut}
              onStartFamily={onStartFamily}
              onManage={session.readOnly ? undefined : () => setManageOpen(true)}
              onAgent={session.isOwner && !session.readOnly ? () => setAgentOpen(true) : undefined}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {pending.map((inv) => (
          <div key={inv.id} className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-primary/40 bg-primary/10 px-4 py-3">
            <span className="text-2xl">🎁</span>
            <span className="flex-1 text-sm">
              <b>{inv.invited_by ?? "Someone"}</b> invited you to join <b>{inv.name}</b>.
            </span>
            <Button size="sm" className="font-heading" onClick={() => answerInvite(inv.id, true)}>
              Join {inv.name}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => answerInvite(inv.id, false)}>
              No thanks
            </Button>
          </div>
        ))}
        {notice && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-secondary px-4 py-3 text-sm font-semibold text-secondary-foreground">
            <span className="flex-1">{notice}</span>
            <button onClick={onDismissNotice} aria-label="Dismiss" className="text-lg leading-none">
              ×
            </button>
          </div>
        )}
        {account.guest && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-dashed border-evergreen/50 bg-secondary/50 px-4 py-3">
            <span className="text-2xl">🎅</span>
            <span className="flex-1 text-sm">
              <b>You&apos;re peeking at a sample family.</b> Look around all you like. To make your own list and invite your family, create a free account.
            </span>
            <Button size="sm" onClick={onCreateAccount}>
              Create my account
            </Button>
          </div>
        )}
        {!account.guest && session.readOnly && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-dashed border-evergreen/50 bg-secondary/50 px-4 py-3 text-sm">
            <span className="text-2xl">🎅</span>
            <span className="flex-1">
              <b>You&apos;re snooping on the sample family.</b> It&apos;s look-only. Switch back to your family from your avatar menu.
            </span>
          </div>
        )}
        {!session.readOnly && (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold">{session.listName}</h1>
            {!session.isOwner && <span className="text-sm text-muted-foreground">you&apos;re a member</span>}
            <Button size="sm" variant="secondary" className="font-heading" onClick={() => setManageOpen(true)}>
              👪 {session.isOwner ? "Manage family" : "Family"}
            </Button>
          </div>
        )}
        {error && <p className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">Couldn&apos;t load feeds: {error}</p>}
        {!client || !feeds ? (
          !error && <Loading />
        ) : (
          <StreamFeeds client={client}>
            <AppBody
              account={account}
              onCreateAccount={onCreateAccount}
              manageOpen={manageOpen}
              setManageOpen={setManageOpen}
              agentOpen={agentOpen}
              setAgentOpen={setAgentOpen}
              session={session}
              feeds={feeds}
              feedsClient={client}
              chatClient={chatClient}
              access={access}
              refreshAccess={refreshAccess}
            />
          </StreamFeeds>
        )}
      </main>
    </div>
  )
}

function Loading() {
  return (
    <div className="flex flex-col items-center gap-3 py-24 text-muted-foreground">
      <div className="size-10 animate-bounce rounded-xl bg-primary" />
      <p className="font-heading">Checking the list twice…</p>
    </div>
  )
}

/** Watches one members-only secret feed and reports its activities upward. */
function SecretFeedReader({ client, feedId, onChange }: { client: FeedsClient; feedId: string; onChange: (id: string, acts: ActivityResponse[] | null) => void }) {
  const feed = useMemo(() => client.feed("secret", feedId), [client, feedId])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let mounted = true
    const timer = setTimeout(async () => {
      try {
        await feed.getOrCreate({ watch: true, limit: 100 })
        if (mounted) setReady(true)
      } catch {
        // Not a member (anymore) — Stream refuses the read, which is the point.
        if (mounted) onChange(feedId, null)
      }
    }, 50)
    return () => {
      mounted = false
      clearTimeout(timer)
      onChange(feedId, null)
    }
  }, [feed, feedId, onChange])
  return ready ? <SecretFeedActivities feed={feed} feedId={feedId} onChange={onChange} /> : null
}

function SecretFeedActivities({ feed, feedId, onChange }: { feed: Feed; feedId: string; onChange: (id: string, acts: ActivityResponse[] | null) => void }) {
  const { activities } = useFeedActivities(feed)
  useEffect(() => {
    onChange(feedId, activities ?? [])
  }, [activities, feedId, onChange])
  return null
}

const ofType = (acts: ActivityResponse[], type: string) => acts.filter((a) => a.type === type)
const newestFirst = (a: ActivityResponse, b: ActivityResponse) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()

function AppBody({
  account,
  onCreateAccount,
  manageOpen,
  setManageOpen,
  agentOpen,
  setAgentOpen,
  session,
  feeds,
  feedsClient,
  chatClient,
  access,
  refreshAccess,
}: {
  account: Account
  onCreateAccount: () => void
  manageOpen: boolean
  setManageOpen: (o: boolean) => void
  agentOpen: boolean
  setAgentOpen: (o: boolean) => void
  session: Session
  feeds: Feeds
  feedsClient: FeedsClient
  chatClient: StreamChat | null
  access: Access
  refreshAccess: () => Promise<void>
}) {
  const { activities: recipientActivities = [] } = useFeedActivities(feeds.recipients)
  const { activities: shared = [] } = useFeedActivities(feeds.shared)
  const { activities: listDeals = [] } = useFeedActivities(feeds.deals)
  const { activities: listPurchases = [] } = useFeedActivities(feeds.purchased)
  const { activities: listChecks = [] } = useFeedActivities(feeds.checks)

  const [secretActs, setSecretActs] = useState<Record<string, ActivityResponse[]>>({})
  const onSecret = useCallback((id: string, acts: ActivityResponse[] | null) => {
    setSecretActs((prev) => {
      if (acts === null) {
        if (!(id in prev)) return prev
        const next = { ...prev }
        delete next[id]
        return next
      }
      return prev[id] === acts ? prev : { ...prev, [id]: acts }
    })
  }, [])
  const secretAll = useMemo(() => Object.values(secretActs).flat(), [secretActs])

  // People saved a moment ago, shown until the feeds catch up (Stream reads can lag a few seconds).
  const [justSaved, setJustSaved] = useState<Recipient[]>([])
  // Sample family: people a visitor adds. Kept only in memory for this tab, never sent anywhere.
  const [previewPeople, setPreviewPeople] = useState<Recipient[]>([])
  const addPreviewPeople = useCallback((people: Recipient[]) => {
    setPreviewPeople((cur) => [...cur.filter((c) => !people.some((p) => p.id === c.id)), ...people])
  }, [])
  const notePeopleSaved = useCallback((people: Recipient[]) => {
    setJustSaved(people)
    setTimeout(() => setJustSaved((cur) => (cur === people ? [] : cur)), 20_000)
  }, [])
  const recipients = useMemo(() => {
    const fromFeeds = [...ofType(recipientActivities, "recipient"), ...ofType(secretAll, "recipient")]
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((a) => normalizeRecipient(a.custom))
      .filter((r) => r?.id)
    const withPreview = [...fromFeeds, ...previewPeople.filter((p) => !fromFeeds.some((f) => f.id === p.id))]
    if (!justSaved.length) return withPreview
    const saved = new Map(justSaved.map((r) => [r.id, r]))
    const merged = withPreview.map((r) => saved.get(r.id) ?? r)
    return [...merged, ...justSaved.filter((r) => !withPreview.some((f) => f.id === r.id))]
  }, [recipientActivities, secretAll, justSaved, previewPeople])
  // Deals the agent just added, shown until the feeds return them (reads can lag behind writes).
  const [justAdded, setJustAdded] = useState<ActivityResponse[]>([])
  const noteDealsAdded = useCallback((acts: ActivityResponse[]) => {
    if (!acts?.length) return
    setJustAdded((cur) => [...cur.filter((a) => !acts.some((n) => n.id === a.id)), ...acts])
  }, [])
  // Sample family: deals and purchases a visitor makes. Kept only in memory for this tab.
  const [previewDeals, setPreviewDeals] = useState<ActivityResponse[]>([])
  const addPreviewDeal = useCallback((deal: Deal) => {
    const now = new Date().toISOString()
    const id = `preview-${Math.random().toString(36).slice(2, 10)}`
    const base = { created_at: now, updated_at: now, user: { id: session.listId, name: "Sample" } }
    const acts = [{ ...base, id, type: "deal", custom: deal }] as unknown as ActivityResponse[]
    if (deal.status === "purchased")
      acts.push({ ...base, id: `${id}-buy`, type: "purchase", custom: { ...deal, deal_activity_id: id } } as unknown as ActivityResponse)
    setPreviewDeals((cur) => [...cur, ...acts])
  }, [session.listId])
  const deals = useMemo(() => {
    const fromFeeds = [...listDeals, ...ofType(secretAll, "deal")]
    const pending = justAdded.filter((a) => !fromFeeds.some((f) => f.id === a.id))
    return [...fromFeeds, ...pending, ...ofType(previewDeals, "deal")].sort(newestFirst)
  }, [listDeals, secretAll, justAdded, previewDeals])
  const purchases = useMemo(
    () => [...listPurchases, ...ofType(secretAll, "purchase"), ...ofType(previewDeals, "purchase")].sort(newestFirst),
    [listPurchases, secretAll, previewDeals]
  )
  const checks = useMemo(() => [...listChecks, ...ofType(secretAll, "check")].sort(newestFirst), [listChecks, secretAll])

  // The owner's pick from the Deals toggle, or else whatever people's details use (budget, # of gifts, or both).
  const listMode: TrackMode =
    (recipientActivities.find((a) => a.type === "settings")?.custom as { mode?: TrackMode } | undefined)?.mode ?? inferTrackMode(recipients)
  const [viewMode, setViewMode] = useState<TrackMode | null>(null)
  const mode = viewMode ?? listMode
  const isOwner = session.isOwner
  const [tab, setTab] = useState<string>("deals")
  const [addOpen, setAddOpen] = useState(false)
  const [editPerson, setEditPerson] = useState<Recipient | null>(null)
  const [agent, setAgent] = useState<AgentInfo | null>(null)
  const refreshAgent = useCallback(async () => {
    const res = await fetch(`/api/agent/config?listId=${encodeURIComponent(session.listId)}`)
    if (res.ok) setAgent((await res.json()).agent)
  }, [session.listId])
  useEffect(() => {
    let mounted = true
    const timer = setTimeout(() => mounted && refreshAgent().catch(() => {}), 50)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [refreshAgent])

  // Deal status changes arrive live on the deals feed; when the number of purchased deals
  // changes (e.g. someone else bought a gift), re-pull the purchased feed so it stays in sync.
  const purchasedDeals = deals.filter((d) => (d.custom as { status?: string }).status === "purchased").length
  useEffect(() => {
    let mounted = true
    const timer = setTimeout(() => {
      if (mounted) feeds.purchased.getOrCreate({ watch: true, limit: 100 }).catch(() => {})
    }, 400)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [purchasedDeals, feeds.purchased])

  // Brand-new list with no people yet → start in the wizard.
  useEffect(() => {
    if (isOwner && recipientActivities.length === 0 && secretAll.length === 0) setTab("people")
  }, [isOwner, recipientActivities.length, secretAll.length])


  const members = useMemo(() => (access.members.length ? access.members : [{ id: session.listId, name: session.listId }]), [access.members, session.listId])

  const [chatFor, setChatFor] = useState<ActivityResponse | null>(null)

  // After an edit or an agent run, re-read the list's feeds instead of waiting for a page refresh.
  // Stream reads can lag a moment behind writes, so read again a few times shortly after.
  const refreshAfterEdit = useCallback(async () => {
    const reread = async () => {
      await refreshAccess().catch(() => {})
      const ids = [...new Set([...access.secretFeedIds, ...Object.keys(secretActs)])]
      await Promise.all([
        feeds.recipients.getOrCreate({ watch: true, limit: 100 }),
        feeds.deals.getOrCreate({ watch: true, limit: 100 }),
        feeds.checks.getOrCreate({ watch: true, limit: 100 }),
        ...ids.map((id) => feedsClient.feed("secret", id).getOrCreate({ watch: true, limit: 100 })),
      ]).catch(() => {})
    }
    await reread()
    for (const ms of [1500, 4000, 9000, 16000]) setTimeout(() => void reread(), ms)
  }, [refreshAccess, access.secretFeedIds, secretActs, feeds.recipients, feeds.deals, feeds.checks, feedsClient])

  const ctx: Ctx = {
    session,
    feeds,
    recipients,
    deals,
    purchases,
    checks,
    members,
    isOwner,
    mode,
    setViewMode,
    openChat: setChatFor,
    chatClient,
    refreshAccess: refreshAfterEdit,
    notePeopleSaved,
    addPreviewPeople,
    addPreviewDeal,
    noteDealsAdded,
    openAddPerson: () => setAddOpen(true),
    openEditPerson: setEditPerson,
    openManage: () => setManageOpen(true),
    agent,
    refreshAgent,
    openAgentSetup: () => setAgentOpen(true),
    createAccount: onCreateAccount,
  }

  return (
    <SleighedCtx.Provider value={ctx}>
      {access.secretFeedIds.map((id) => (
        <SecretFeedReader key={id} client={feedsClient} feedId={id} onChange={onSecret} />
      ))}
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-6">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          <TabsList className="w-max">
            <TabsTrigger value="deals">🎁 Deals ({deals.filter((d) => (d.custom as { status?: string }).status !== "purchased").length})</TabsTrigger>
            <TabsTrigger value="purchased">✅ Purchased ({purchases.length})</TabsTrigger>
            <TabsTrigger value="checks">🔎 Deal checks</TabsTrigger>
            <TabsTrigger value="chat">📬 Inbox</TabsTrigger>
            <TabsTrigger value="people">🎄 People ({recipients.length})</TabsTrigger>
          </TabsList>
          </div>
        </div>
        <TabsContent value="deals">
          <DealFeed onAddPeople={() => setTab("people")} />
        </TabsContent>
        <TabsContent value="purchased">
          <PurchasedFeed />
        </TabsContent>
        <TabsContent value="checks">
          <ChecksFeed />
        </TabsContent>
        <TabsContent value="chat">
          {account.guest && !session.readOnly ? (
            <div className="rounded-3xl border-2 border-dashed p-12 text-center text-muted-foreground">
              <div className="mb-2 text-5xl">💬</div>
              Every gift gets its own little chat: @mention family, 👍 ideas, and keep secret gifts secret.{" "}
              <button className="font-semibold text-primary underline" onClick={onCreateAccount}>
                Create an account
              </button>{" "}
              to try it with your own family.
            </div>
          ) : (
            <GiftChats />
          )}
        </TabsContent>
        <TabsContent value="people">
          {isOwner && recipients.length === 0 ? <Wizard onDone={() => setTab("deals")} /> : <PeoplePage />}
        </TabsContent>
      </Tabs>
      <ManageFamilyDialog open={manageOpen} onOpenChange={setManageOpen} />
      <AgentSetupDialog open={agentOpen} onOpenChange={setAgentOpen} />
      {session.readOnly ? (
        <SampleChatDialog activity={chatFor} onClose={() => setChatFor(null)} onCreateAccount={onCreateAccount} />
      ) : (
        <GiftChatDialog activity={chatFor} onClose={() => setChatFor(null)} />
      )}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
          <DialogTitle className="sr-only">Add a person</DialogTitle>
          {addOpen && <Wizard addMode onDone={() => setAddOpen(false)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!editPerson} onOpenChange={(o) => !o && setEditPerson(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
          <DialogTitle className="sr-only">Edit a person</DialogTitle>
          {editPerson && <Wizard key={editPerson.id} edit={editPerson} onDone={() => setEditPerson(null)} />}
        </DialogContent>
      </Dialog>
    </SleighedCtx.Provider>
  )
}
