// Make a Sleighed account an app admin: every family they own runs on the app's Anthropic key
// (ANTHROPIC_API_KEY in .env.local) with no weekly limit. Other families keep the free tier.
// Usage: node scripts/make-admin.mjs <email or old username> [--remove]
import { DatabaseSync } from "node:sqlite"
const [name, flag] = process.argv.slice(2)
if (!name) throw new Error("usage: node scripts/make-admin.mjs <email or old username> [--remove]")
const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
const d = new DatabaseSync("data/sleighed.db")
const u = name.includes("@")
  ? d.prepare("SELECT id, username FROM users WHERE email = ?").get(name.trim().toLowerCase())
  : d.prepare("SELECT id, username FROM users WHERE username_key = ? OR id = ?").get(key, key)
if (!u) throw new Error(`No account called "${name}"`)
d.prepare("UPDATE users SET is_admin = ? WHERE id = ?").run(flag === "--remove" ? 0 : 1, u.id)
const fams = d.prepare("SELECT name FROM families WHERE owner_id = ?").all(u.id).map((f) => f.name)
console.log(`${u.username} is ${flag === "--remove" ? "no longer an admin" : "now an app admin"}. Families on the house: ${fams.join(", ") || "none yet"}`)
