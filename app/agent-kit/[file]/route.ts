import fs from "node:fs/promises"
import path from "node:path"

// Download the ready-made agent files (examples/sleighed-agent) from the agent guide.
const FILES = new Set(["agent-server.mjs", "chatgpt.mjs", "claude.mjs", "server.mjs", "package.json"])

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params
  if (!FILES.has(file)) return new Response("Not found", { status: 404 })
  const body = await fs.readFile(path.join(process.cwd(), "examples", "sleighed-agent", file), "utf8")
  return new Response(body, {
    headers: {
      "content-type": file.endsWith(".json") ? "application/json" : "text/javascript; charset=utf-8",
      "content-disposition": `attachment; filename="${file}"`,
    },
  })
}
