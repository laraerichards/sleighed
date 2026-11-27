import "server-only"
import { randomBytes } from "node:crypto"
import { AuthError } from "./auth"
import { db } from "./db"
import { isMember, isOwner } from "./membership"

/** The public demo list anyone signed in may join. */
export const SAMPLE_LIST = "sample"

/** Guests can look at the sample list but not change anything. */
export function assertNotGuest(userId: string) {
  if (userId.startsWith("guest-")) throw new AuthError(403, "You're peeking as a guest. Create an account to claim gifts and start your own list.")
}

/** 403 unless the user is the list owner or a member. */
export async function assertMember(listId: string, userId: string) {
  if (!isMember(listId, userId)) throw new AuthError(403, "You're not in this family. Ask the owner for an invite link.")
}

/** Anyone can look at the sample family, but nobody changes it. */
export function assertCanChange(listId: string, userId: string) {
  assertNotGuest(userId)
  if (listId === SAMPLE_LIST) throw new AuthError(403, "The sample family is look-only. Start your own family to claim gifts.")
}

/** 403 unless the user owns the list. */
export function assertOwner(listId: string, userId: string) {
  if (!isOwner(listId, userId)) throw new AuthError(403, "Only the family owner can do that.")
}

const INVITE_DAYS = 14

export function createInvite(listId: string, createdBy: string) {
  const token = randomBytes(18).toString("base64url")
  db()
    .prepare("INSERT INTO invites (token, list_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .run(token, listId, createdBy, Date.now(), Date.now() + INVITE_DAYS * 86400_000)
  return { token, expiresInDays: INVITE_DAYS }
}

/** The list an invite link points to, if it's still valid. Links can be reused by the whole family until they expire. */
export function inviteList(token: string | null): string | null {
  if (!token) return null
  const row = db().prepare("SELECT list_id, expires_at FROM invites WHERE token = ?").get(token) as
    | { list_id: string; expires_at: number }
    | undefined
  return row && row.expires_at > Date.now() ? row.list_id : null
}
