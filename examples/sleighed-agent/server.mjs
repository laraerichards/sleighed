// The simplest possible Sleighed agent: returns one made-up idea, so you can test the connection.
// For real deals, run chatgpt.mjs or claude.mjs instead (same setup).
//   SLEIGHED_SECRET=slgh_... node server.mjs
import { startAgent } from "./agent-server.mjs"

startAgent(
  async (task) => ({
    summary: `${task.agent.name} here! This is the example agent, so just one pretend idea.`,
    deals: [
      {
        title: `Example gift for ${task.recipient.name}`,
        url: "https://example.com/gift",
        retailer: "Example Store",
        price: Math.min(25, task.recipient.budget || 25),
        price_evidence: "good_value",
        why: `Matches ${task.recipient.name}'s interests`,
        gift_score: 6,
      },
    ],
  }),
  { name: "Example agent" }
)
