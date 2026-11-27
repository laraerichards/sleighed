import { randomBytes } from "node:crypto"
import { handle, hashPassword, publicUser, rateLimit, startSession } from "@/lib/auth"
import { avatarImage } from "@/lib/avatars"
import { db, type UserRow } from "@/lib/db"
import { stream } from "@/lib/stream-server"

// POST — "Peek at a sample family": a throwaway Guest Elf account (random, unusable password)
// that can look around the sample list but can't change it.
export const POST = handle(async (req: Request) => {
  rateLimit(`guest:${req.headers.get("x-forwarded-for") ?? "local"}`, 30, 60 * 60_000)
  const id = `guest-${randomBytes(4).toString("hex")}`
  const name = "Guest Elf"
  db()
    .prepare("INSERT INTO users (id, username, username_key, pw_hash, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, name, id, hashPassword(randomBytes(24).toString("hex")), "elf", Date.now())
  await stream().upsertUsers([{ id, name, role: "user", image: avatarImage("elf"), custom: { avatar: "elf", guest: true } }])
  await startSession(id)
  return Response.json({ user: publicUser(db().prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow) })
})
