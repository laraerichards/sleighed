// A Sleighed agent powered by ChatGPT (OpenAI API), running on YOUR computer with YOUR key.
// Sleighed never sees your OpenAI key.
//   OPENAI_API_KEY=sk-... SLEIGHED_SECRET=slgh_... node chatgpt.mjs
// Optional: OPENAI_MODEL=gpt-6.2-sol (cheaper; default gpt-6.2-astra)
import { brief, startAgent, toJsonInstructions } from "./agent-server.mjs"

const KEY = process.env.OPENAI_API_KEY
const MODEL = process.env.OPENAI_MODEL ?? "gpt-6.2-astra"
if (!KEY) {
  console.error("Set OPENAI_API_KEY (platform.openai.com → API keys).")
  process.exit(1)
}

async function respond(body) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, ...body }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(`OpenAI error ${res.status}: ${data.error?.message ?? ""}`)
  // Text lives in output[] → message → content[] → output_text.
  return (data.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text)
    .join("\n")
}

startAgent(
  async (task) => {
    // 1) Research with web search. 2) Turn it into Sleighed's JSON with a strict schema.
    const report = await respond({ instructions: task.instructions, input: brief(task), tools: [{ type: "web_search" }] })
    const json = await respond({
      instructions: toJsonInstructions(task),
      input: report,
      text: { format: { type: "json_schema", name: "sleighed_deals", schema: task.response_schema, strict: true } },
    })
    return JSON.parse(json)
  },
  { name: `ChatGPT (${MODEL})` }
)
