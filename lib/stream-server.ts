import "server-only"
import { randomBytes } from "node:crypto"
import { StreamClient, type ActivityResponse } from "@stream-io/node-sdk"
import { isHiddenFrom } from "./people"
import { normalizeRecipient, type Deal, type Recipient } from "./types"
import { familyMemberIds } from "./membership"

let _client: StreamClient | null = null
export function stream() {
  if (!_client) {
    const key = process.env.STREAM_API_KEY ?? process.env.NEXT_PUBLIC_STREAM_API_KEY
    const secret = process.env.STREAM_API_SECRET
    if (!key || !secret) throw new Error("Missing STREAM_API_KEY / STREAM_API_SECRET in .env.local")
    _client = new StreamClient(key, secret)
  }
  return _client
}

export function apiKey() {
  return (process.env.STREAM_API_KEY ?? process.env.NEXT_PUBLIC_STREAM_API_KEY)!
}

/*
 * Feed layout (one set per list; a list is a household keyed by its owner's user id):
 *   recipients:<list>  deals:<list>  purchased:<list>  checks:<list>   members-only: owner + invited family
 *   secret:<list>--<recipientId>--<random>                             members-only, minus the people it's hidden from
 *   shared:<user>                                                      private inbox of gifts shared with that user
 * A "secret" recipient keeps their person card, deals, purchases and agent checks in their own
 * secret feed, so Stream itself refuses reads from anyone who isn't a member.
 */
const LIST_GROUPS = ["recipients", "deals", "purchased", "checks"] as const
const GROUP_VISIBILITY = { recipients: "members", deals: "members", purchased: "members", checks: "members", secret: "members", shared: "private" } as const

let groupsReady: Promise<void> | null = null
export function ensureFeedGroups() {
  if (!groupsReady) {
    groupsReady = (async () => {
      const c = stream()
      for (const [id, default_visibility] of Object.entries(GROUP_VISIBILITY)) {
        await c.feeds.getOrCreateFeedGroup({ id, default_visibility, activity_selectors: [{ type: "current_feed" }] })
      }
    })().catch((e) => {
      groupsReady = null
      throw e
    })
  }
  return groupsReady
}

export const familyChannelId = (listId: string) => `sleighed-${listId}`
// Secret feed + chat ids carry a random suffix and are only ever created by the server, so a family
// member can't pre-create (and so own) the feed for "their" secret before the list owner does.
const newSecretFeedId = (listId: string, recipientId: string) => `${listId}--${recipientId}--${randomBytes(6).toString("hex")}`
export const secretChannelId = (secretFeedId: string) => `sleighed-${secretFeedId}`

/** Everyone in the family (owner + members), from the database. */
export async function listMembers(listId: string): Promise<string[]> {
  return familyMemberIds(listId)
}

interface SecretFeedInfo {
  feedId: string
  recipientId: string
  hiddenFrom: string[]
}

/** All secret feeds of a list (server-side only; never sent to clients wholesale). */
export async function secretFeeds(listId: string): Promise<SecretFeedInfo[]> {
  const res = await stream().feeds.queryFeeds({
    filter: { group_id: "secret", created_by_id: listId },
    limit: 100,
  })
  return res.feeds
    // Only feeds the list owner created and the server tagged with a recipient count.
    .filter((f) => f.id.startsWith(`${listId}--`) && f.created_by?.id === listId && typeof f.custom?.recipient_id === "string")
    .map((f) => ({
      feedId: f.id,
      recipientId: String(f.custom!.recipient_id),
      hiddenFrom: (f.custom?.hidden_from as string[] | undefined) ?? [],
    }))
}

/** The secret feeds (and their chat channels) a given user may see. */
export async function secretAccessFor(listId: string, userId: string) {
  const all = await secretFeeds(listId)
  const visible = all.filter((s) => !isHiddenFrom(s.hiddenFrom, userId))
  return {
    secretFeedIds: visible.map((s) => s.feedId),
    secretChannels: visible.map((s) => ({ id: secretChannelId(s.feedId), recipientId: s.recipientId })),
  }
}

/** Create the list's feeds (owned by the list owner) and add the user everywhere they're allowed. */
export async function ensureList(listId: string, memberId: string) {
  await ensureFeedGroups()
  const c = stream()
  for (const group of LIST_GROUPS) {
    const feed = c.feeds.feed(group, listId)
    await feed.getOrCreate({ user_id: listId, data: { visibility: "members" } })
    if (memberId !== listId) {
      await feed.updateFeedMembers({ operation: "upsert", members: [{ user_id: memberId, role: "feed_member" }] })
    }
  }
  await c.feeds.feed("shared", memberId).getOrCreate({ user_id: memberId, data: { visibility: "private" } })
  if (memberId !== listId) {
    for (const s of await secretFeeds(listId)) {
      if (isHiddenFrom(s.hiddenFrom, memberId)) {
        // Hidden by email before they joined: pin their account id too, so changing their email
        // later can't un-hide them.
        if (!s.hiddenFrom.includes(memberId)) {
          const custom = { recipient_id: s.recipientId, hidden_from: [...s.hiddenFrom, memberId] }
          await c.feeds.updateFeed({ feed_group_id: "secret", feed_id: s.feedId, custom })
        }
        continue
      }
      await c.feeds.feed("secret", s.feedId).updateFeedMembers({ operation: "upsert", members: [{ user_id: memberId, role: "feed_member" }] })
      // Make sure the secret chat exists (older data may lack it) before adding the member.
      const ch = c.chat.channel("messaging", secretChannelId(s.feedId))
      await ch.getOrCreate({ data: { created_by_id: listId, custom: { sleighed_list: listId, secret_for: s.recipientId } } })
      await ch.update({ add_members: [{ user_id: memberId }] })
    }
  }
}

/** One Stream Chat channel per family list; every invited member is a channel member (so @mentions work). */
export async function ensureFamilyChannel(listId: string, memberIds: string[]) {
  const ch = stream().chat.channel("messaging", familyChannelId(listId))
  await ch.getOrCreate({
    data: { created_by_id: listId, custom: { name: `Family gift chat 🎄`, sleighed_list: listId } },
  })
  const add = memberIds
  if (add.length) await ch.update({ add_members: add.map((user_id) => ({ user_id })) })
}

/**
 * Make sure a secret recipient's feed + chat exist and contain exactly the people allowed to see them:
 * every list member except the owner-chosen hidden_from (the owner is the feed owner, always included).
 */
export async function syncSecretRecipient(listId: string, r: Recipient, recipientName = r.name): Promise<string> {
  const c = stream()
  const hidden = r.hidden_from ?? []
  const allowed = (await listMembers(listId)).filter((id) => id !== listId && !isHiddenFrom(hidden, id))
  const feedId = (await secretFeeds(listId)).find((s) => s.recipientId === r.id)?.feedId ?? newSecretFeedId(listId, r.id)
  const feed = c.feeds.feed("secret", feedId)
  const got = await feed.getOrCreate({
    user_id: listId,
    data: { visibility: "members", name: `${recipientName} (secret)`, custom: { recipient_id: r.id, hidden_from: hidden } },
  })
  if (got.feed.created_by?.id !== listId) throw new Error("Secret feed ownership mismatch")
  await c.feeds.updateFeed({ feed_group_id: "secret", feed_id: feedId, custom: { recipient_id: r.id, hidden_from: hidden } })
  await feed.updateFeedMembers({ operation: "set", members: allowed.map((user_id) => ({ user_id, role: "feed_member" })) })

  const ch = c.chat.channel("messaging", secretChannelId(feedId))
  await ch.getOrCreate({
    data: {
      created_by_id: listId,
      custom: { name: `🤫 Secret: gifts for ${recipientName}`, sleighed_list: listId, secret_for: r.id },
    },
  })
  const state = await ch.getOrCreate({ state: true, members: { limit: 100 } })
  const current = (state.members ?? []).map((m) => m.user_id ?? m.user?.id).filter(Boolean) as string[]
  const remove = current.filter((id) => id !== listId && !allowed.includes(id))
  const add = allowed.filter((id) => !current.includes(id))
  if (remove.length) await ch.update({ remove_members: remove })
  if (add.length) await ch.update({ add_members: add.map((user_id) => ({ user_id })) })
  return feedId
}

export async function listActivities(group: string, feedId: string, limit = 100): Promise<ActivityResponse[]> {
  const listId = group === "secret" ? feedId.split("--")[0] : feedId // secret ids start with the owner's list id
  const res = await stream().feeds.feed(group, feedId).getOrCreate({ user_id: listId, limit })
  return res.activities
}

/** Every activity of a kind for a list: the public list feed plus each secret feed (server-side view). */
export async function listAll(listId: string, kind: "recipient" | "deal" | "purchase" | "check") {
  const group = { recipient: "recipients", deal: "deals", purchase: "purchased", check: "checks" }[kind]
  const out: { activity: ActivityResponse; feed: string }[] = (await listActivities(group, listId))
    .filter((a) => a.type === kind)
    .map((activity) => ({ activity, feed: `${group}:${listId}` }))
  for (const s of await secretFeeds(listId)) {
    for (const a of await listActivities("secret", s.feedId)) {
      if (a.type === kind) out.push({ activity: a, feed: `secret:${s.feedId}` })
    }
  }
  return out
}

export async function getRecipients(listId: string): Promise<Recipient[]> {
  return (await listAll(listId, "recipient")).map(({ activity }) => normalizeRecipient(activity.custom))
}

/** Which feed holds things for this recipient: their secret feed if they have one, else the list feed. */
export async function feedFor(listId: string, recipientId: string, kind: "deal" | "purchase" | "check" | "recipient") {
  const secret = (await secretFeeds(listId)).find((s) => s.recipientId === recipientId)
  if (secret) return `secret:${secret.feedId}`
  return `${{ deal: "deals", purchase: "purchased", check: "checks", recipient: "recipients" }[kind]}:${listId}`
}

export async function addDeal(listId: string, deal: Deal) {
  return stream().feeds.addActivity({
    type: "deal",
    feeds: [await feedFor(listId, deal.recipient_id, "deal")],
    user_id: listId,
    text: deal.title,
    custom: deal as unknown as Record<string, unknown>,
  })
}

export async function addCheck(listId: string, text: string, custom: Record<string, unknown> & { recipient_id: string }) {
  return stream().feeds.addActivity({
    type: "check",
    feeds: [await feedFor(listId, custom.recipient_id, "check")],
    user_id: listId,
    text,
    custom,
  })
}

/** One chat per gift. Channel ids only allow a-z0-9_- so the activity id is cleaned up. */
export const giftChannelId = (activityId: string) => `gift-${activityId.toLowerCase().replace(/[^a-z0-9_-]/g, "")}`.slice(0, 64)

/**
 * Make sure a gift's chat exists and holds exactly the family members allowed to see that gift
 * (everyone, minus the people a secret gift is hidden from). Returns the channel id.
 */
export async function ensureGiftChannel(listId: string, activity: ActivityResponse, hiddenFrom: string[]) {
  const c = stream()
  const deal = activity.custom as unknown as Deal
  const allowed = familyMemberIds(listId).filter((id) => !isHiddenFrom(hiddenFrom, id))
  const id = giftChannelId(activity.id)
  const ch = c.chat.channel("messaging", id)
  const state = await ch.getOrCreate({
    state: true,
    members: { limit: 100 },
    data: {
      created_by_id: listId,
      custom: {
        name: deal.title,
        kind: "gift",
        sleighed_list: listId,
        deal_activity_id: activity.id,
        recipient_id: deal.recipient_id,
        recipient_name: deal.recipient_name,
        price: deal.price,
        retailer: deal.retailer,
        url: deal.url,
      },
    },
  })
  const current = (state.members ?? []).map((m) => m.user_id ?? m.user?.id).filter(Boolean) as string[]
  const add = allowed.filter((u) => !current.includes(u))
  const remove = current.filter((u) => u !== listId && !allowed.includes(u))
  if (add.length) await ch.update({ add_members: add.map((user_id) => ({ user_id })) })
  if (remove.length) await ch.update({ remove_members: remove })
  return id
}
