import "server-only"
import { db, type FamilyRow } from "./db"

/** Database is the source of truth for who's in which family; Stream feed membership mirrors it. */
export function familyById(id: string) {
  return (db().prepare("SELECT * FROM families WHERE id = ?").get(id) as unknown as FamilyRow | undefined) ?? null
}

export function familyMemberIds(familyId: string): string[] {
  return (db().prepare("SELECT user_id FROM memberships WHERE family_id = ? ORDER BY joined_at").all(familyId) as unknown as { user_id: string }[]).map(
    (r) => r.user_id
  )
}

export function isMember(familyId: string, userId: string) {
  return !!db().prepare("SELECT 1 FROM memberships WHERE family_id = ? AND user_id = ?").get(familyId, userId)
}

export function isOwner(familyId: string, userId: string) {
  return familyById(familyId)?.owner_id === userId
}

export function addMember(familyId: string, userId: string) {
  db()
    .prepare("INSERT OR IGNORE INTO memberships (family_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)")
    .run(familyId, userId, Date.now())
}

export function userFamilies(userId: string) {
  return db()
    .prepare(
      "SELECT f.*, m.role FROM memberships m JOIN families f ON f.id = m.family_id WHERE m.user_id = ? ORDER BY m.role = 'owner' DESC, m.joined_at DESC"
    )
    .all(userId) as unknown as (FamilyRow & { role: "owner" | "member" })[]
}
