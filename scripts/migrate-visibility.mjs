// One-time: tighten existing Sleighed feeds. List feeds → members-only, shared inboxes → private,
// and make the feed-group defaults match for feeds created from now on.
import fs from "node:fs"
import { StreamClient } from "@stream-io/node-sdk"
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)="?([^"]*)"?$/)
  if (m) process.env[m[1]] = m[2]
}
const c = new StreamClient(process.env.NEXT_PUBLIC_STREAM_API_KEY ?? process.env.STREAM_API_KEY, process.env.STREAM_API_SECRET)
const DEFAULTS = { recipients: "members", deals: "members", purchased: "members", checks: "members", secret: "members", shared: "private" }
for (const [id, default_visibility] of Object.entries(DEFAULTS)) {
  await c.feeds.getOrCreateFeedGroup({ id, default_visibility, activity_selectors: [{ type: "current_feed" }] })
  await c.feeds.updateFeedGroup({ id, default_visibility })
  console.log("group", id, "→", default_visibility)
}
for (const group of Object.keys(DEFAULTS)) {
  const { feeds } = await c.feeds.queryFeeds({ filter: { group_id: group }, limit: 100 })
  for (const f of feeds) {
    const want = DEFAULTS[group]
    if (f.visibility === want) continue
    await c.feeds.feed(group, f.id).changeFeedVisibility({ visibility: want })
    console.log(`${group}:${f.id}`, f.visibility, "→", want)
  }
}
