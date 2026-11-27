// Rename a person on a list everywhere (person card + their deals + purchases).
// Usage: node scripts/rename-recipient.mjs <listId> <recipientId> "<New Name>"
import fs from "node:fs"
import { StreamClient } from "@stream-io/node-sdk"
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)="?([^"]*)"?$/)
  if (m) process.env[m[1]] = m[2]
}
const [listId, rid, name] = process.argv.slice(2)
if (!listId || !rid || !name) throw new Error("usage: listId recipientId 'New Name'")
const c = new StreamClient(process.env.NEXT_PUBLIC_STREAM_API_KEY ?? process.env.STREAM_API_KEY, process.env.STREAM_API_SECRET)
let n = 0
for (const g of ["recipients", "deals", "purchased"]) {
  const { activities } = await c.feeds.feed(g, listId).getOrCreate({ user_id: listId, limit: 100 })
  for (const a of activities) {
    const cu = a.custom ?? {}
    if (g === "recipients" && cu.id === rid) {
      await c.feeds.updateActivityPartial({ id: a.id, user_id: listId, set: { "custom.name": name, text: name } }); n++
    } else if (cu.recipient_id === rid) {
      await c.feeds.updateActivityPartial({ id: a.id, user_id: listId, set: { "custom.recipient_name": name } }); n++
    }
  }
}
console.log(`renamed ${n} activities to ${name}`)
