// A Sleighed agent powered by Claude, running on YOUR computer with YOUR Anthropic key.
// Sleighed never sees your key.
//   npm install
//   ANTHROPIC_API_KEY=sk-ant-... SLEIGHED_SECRET=slgh_... node claude.mjs
import Anthropic from "@anthropic-ai/sdk"
import { brief, startAgent, toJsonInstructions } from "./agent-server.mjs"

const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5"
const anthropic = new Anthropic() // reads ANTHROPIC_API_KEY

startAgent(
  async (task) => {
    // 1) Research with live web search (resume if the server pauses a long turn).
    const messages = [{ role: "user", content: brief(task) }]
    let research
    for (let i = 0; i < 4; i++) {
      research = await anthropic.messages
        .stream({
          model: MODEL,
          max_tokens: 32000,
          output_config: { effort: "medium" },
          system: task.instructions,
          tools: [
            { type: "web_search_20260209", name: "web_search", max_uses: 10 },
            { type: "web_fetch_20260209", name: "web_fetch", max_uses: 8 },
          ],
          messages,
        })
        .finalMessage()
      if (research.stop_reason !== "pause_turn") break
      messages.push({ role: "assistant", content: research.content })
    }
    if (research.stop_reason === "refusal") throw new Error("Claude declined this request")
    const report = research.content.filter((b) => b.type === "text").map((b) => b.text).join("\n")

    // 2) Structured output in Sleighed's format.
    const out = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "low", format: { type: "json_schema", schema: task.response_schema } },
      messages: [{ role: "user", content: `${toJsonInstructions(task)}\n\n${report}` }],
    })
    return JSON.parse(out.content.find((b) => b.type === "text")?.text ?? "{}")
  },
  { name: `Claude (${MODEL})` }
)
