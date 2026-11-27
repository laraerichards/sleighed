# 🎁 Sleighed — Christmas shopping, conquered.

A holiday gift-deal agent with a shared family feed, built on **Stream Feeds** + **Stream Chat** (app `1735730`) and Claude.

## What it does

| Tab | Powered by | What's in it |
|---|---|---|
| 🎁 Deals | Feeds `deals:<list>` | Every gift idea the agent found. Filter by person, category, status, price range / max-price slider; sort by best gift, price, real discount, newest. Claim ("I'll get this"), mark purchased, share, or Discuss. |
| ✅ Purchased | Feeds `purchased:<list>` | Everything bought, by whom, for how much. Counts against each person's budget. |
| 🔎 Deal checks | Feeds `checks:<list>` | The agent's running log: new finds and price changes per person. |
| 💬 Family chat | Chat `messaging:sleighed-<list>` | @mention family, 👍 / ❤️ / 🔥 reactions, and gift cards posted from **Discuss**. Invite panel adds people. |
| 💌 Shared with me | Feeds `shared:<user>` | Gifts other people sent you to consider. |
| 🎄 People | Feeds `recipients:<list>` | Setup wizard: people → interests → store bubbles (+ Other) → review. |

**Budget or gift count** — the toggle in the Budget check header switches the whole list between dollars per person and number of gifts per person. New people default to $100 / 3 gifts; change them in the wizard or ⚙️ Settings.

**Secret gifts** — in the wizard, "🤫 Keep secret from" hides a person from chosen family members (by name, even before they're invited). That person's card, deals, purchases and agent checks live in a members-only `secret:<list>--<person>` feed, and "Discuss" goes to a 🤫 secret chat. Stream refuses reads from anyone who isn't a member. List feeds are members-only; `shared:<user>` inboxes are private.

**Sample list** — "👀 Peek at a sample list" on the login screen opens a generic demo (Dad, Mom, Brother, Nephew): `node scripts/seed-family.mjs --sample`.

**Pluggable agents**: each family names its deal elf, picks a personality, and chooses what powers it (Deal checks → Your agent). Sleighed never asks for or stores anyone's AI keys.
- ✨ **Sleighed's agent** runs on the app's `ANTHROPIC_API_KEY`. Families owned by an **app admin** are "on the house" (unlimited). Everyone else gets a **free weekly check** (3 people, cheaper Claude Sonnet 5.5), with a hard **$20/month** cap across all free families, tracked from real usage.
- 💻 **On my computer**: the family runs a ready-made agent (`examples/sleighed-agent/chatgpt.mjs` or `claude.mjs`, downloadable from `/agent-kit/<file>`) with their own key. Their browser relays requests; the server never contacts their machine.
- 🔌 **Online**: their own agent at a public https address (n8n, Zapier, their server…), HMAC-signed requests, private addresses blocked.

Guide: `/agent-api`. Tune with `SLEIGHED_FREE_PEOPLE_PER_WEEK` / `SLEIGHED_FREE_BUDGET_USD`. Make an admin: `node scripts/make-admin.mjs <email>`.

**Grinch Index** — each deal is judged against its *typical* selling price (price-history median), not the retailer's "was" price. `Real deal`, `Fair price`, `Grinch alert` (inflated discount), or `Unverified` (no history found). "Hide Grinch alerts" filters them out.

A **family** owns one shared gift list. Sign up, name your family (names are unique), then invite people with a link from the Family chat tab.

## Run it

```bash
npm install --legacy-peer-deps
getstream env --app-id 1735730 --target next   # writes .env.local (key + secret)
npx next dev -p 31225
```

For the in-app **Run deal check** agent, add an Anthropic key to `.env.local`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

The agent (`lib/agent.ts`) runs per person: Claude Sonnet 5.5 with live web search (capped searches, page reads and page length to keep costs down) researches deals, community deal sites first, then price history; then Claude Haiku 5.5 turns the report into deal cards with structured output. Known URLs are re-priced instead of duplicated, and every run is logged to the checks feed.

## Sample and personal data

```bash
node scripts/seed-family.mjs --sample          # the demo family (agent/sample-config.json + agent/sample-deals.json)
node scripts/seed-family.mjs --sample --reset  # wipe and reseed it
```

To seed your own family from files, put `gift-config.json` (same shape as `agent/sample-config.json`) and any `research/*.json` deal files in `agent/private/`, which is gitignored, then run `node scripts/seed-family.mjs <listId>`. Most people just use the setup wizard in the app instead.

`agent/deal-sites.json` lists the deal and price-history sites the agent checks.

## Notes
- **Accounts** (email + password, scrypt-hashed, plus the name family members see; emails never go to Stream and are only shown to family owners, and Sleighed never sends email) and **families** (unique names, owners, members, invite links) live in `data/sleighed.db` (SQLite, gitignored). Every API route acts as the signed-in user from an httpOnly session cookie; only family owners can edit people, settings, invites or run the agent. The sample family is look-only; "Snoop on a sample family" signs in a throwaway Guest Elf.
- Prices marked **Estimated** came from search results, not the live product page. Check before buying.
- Nothing is ever purchased automatically.
