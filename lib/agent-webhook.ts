import "server-only"
import { createHmac, randomBytes } from "node:crypto"
import { lookup } from "node:dns/promises"
import net from "node:net"

/*
 * Calling a family's own agent. Sleighed POSTs JSON to the URL they gave, signed with a shared
 * secret, and expects JSON back. Because the URL comes from users, every call is guarded:
 * https only, no private/internal addresses (so nobody can aim it at this server's network),
 * a time limit, and a size limit on the reply.
 */
export const AGENT_API_VERSION = "2026-11-27"
const TIMEOUT_MS = 4 * 60_000
const MAX_BYTES = 1_000_000

export class AgentCallError extends Error {}

export const newAgentSecret = () => `slgh_${randomBytes(24).toString("base64url")}`

export function sign(secret: string, timestamp: string, body: string) {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`
}

// Local agents are only allowed while developing on this machine.
const allowLocal = () => process.env.NODE_ENV !== "production" || process.env.SLEIGHED_ALLOW_LOCAL_AGENTS === "1"

function isPrivate(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number)
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    )
  }
  const v6 = ip.toLowerCase()
  if (v6.startsWith("::ffff:")) return isPrivate(v6.slice(7))
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80")
}

/** Throws a friendly error if this URL isn't one Sleighed should call. */
export async function assertSafeAgentUrl(raw: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new AgentCallError("That isn't a valid web address.")
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.protocol !== "https:" && !(local && allowLocal())) throw new AgentCallError("Your agent's address must start with https://")
  if (url.username || url.password) throw new AgentCallError("Leave usernames/passwords out of the address; Sleighed signs each request instead.")
  if (local && allowLocal()) return url
  const addrs = await lookup(url.hostname, { all: true }).catch(() => [])
  if (!addrs.length) throw new AgentCallError(`Couldn't find ${url.hostname}. Check the address.`)
  if (addrs.some((a) => isPrivate(a.address))) throw new AgentCallError("That address points to a private network, which Sleighed won't call.")
  return url
}

/** POST a signed request to the family's agent and return its parsed JSON reply. */
export async function callAgent(rawUrl: string, secret: string, payload: unknown): Promise<unknown> {
  const url = await assertSafeAgentUrl(rawUrl)
  const body = JSON.stringify(payload)
  const ts = String(Math.floor(Date.now() / 1000))
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, {
      method: "POST",
      redirect: "error", // a redirect could sneak around the address check
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        "user-agent": "Sleighed-Agent-Caller/1.0",
        "x-sleighed-timestamp": ts,
        "x-sleighed-signature": sign(secret, ts, body),
      },
      body,
    })
  } catch (e) {
    clearTimeout(timer)
    const name = (e as Error).name
    throw new AgentCallError(name === "AbortError" ? "Your agent took longer than 4 minutes to answer." : "Couldn't reach your agent. Is it running and public?")
  }
  clearTimeout(timer)
  if (!res.ok) throw new AgentCallError(`Your agent answered with an error (HTTP ${res.status}).`)
  const reader = res.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) {
      await reader.cancel()
      throw new AgentCallError("Your agent's reply was too large (over 1 MB).")
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    throw new AgentCallError("Your agent's reply wasn't JSON.")
  }
}
