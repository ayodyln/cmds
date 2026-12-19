import type { Command } from "./registry"

function subsequence(needle: string, hay: string): boolean {
  let i = 0
  for (const ch of hay) if (ch === needle[i]) i++
  return i === needle.length
}

function scoreToken(token: string, c: Command): number {
  const name = c.name.toLowerCase()
  const rest = [c.desc ?? "", c.run, ...(c.tags ?? [])].join(" ").toLowerCase()
  if (name === token) return 1000
  if (name.startsWith(token)) return 500
  if (name.includes(token)) return 300
  if (rest.includes(token)) return 100
  if (subsequence(token, name)) return 50
  return -1
}

/** Every whitespace-separated token must match; higher score = better. */
export function filter(commands: Command[], query: string): Command[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return commands
  return commands
    .map((c) => {
      let total = 0
      for (const t of tokens) {
        const s = scoreToken(t, c)
        if (s < 0) return null
        total += s
      }
      return { c, total }
    })
    .filter((x): x is { c: Command; total: number } => x !== null)
    .sort((a, b) => b.total - a.total)
    .map((x) => x.c)
}
