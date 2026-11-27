import "server-only"
import { db } from "./db"

/**
 * "Keep secret from" lists hold account ids, plus "email:someone@x.com" for people who
 * haven't joined yet. This answers: is this user one of the people a gift is hidden from?
 */
export function isHiddenFrom(hiddenFrom: readonly string[] | null | undefined, userId: string): boolean {
  if (!hiddenFrom?.length) return false
  if (hiddenFrom.includes(userId)) return true
  const emails = hiddenFrom.filter((h) => h.startsWith("email:"))
  if (!emails.length) return false
  const row = db().prepare("SELECT email FROM users WHERE id = ?").get(userId) as { email: string | null } | undefined
  return !!row?.email && emails.includes(`email:${row.email}`)
}
