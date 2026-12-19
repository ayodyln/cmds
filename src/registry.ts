import { homedir } from "node:os"
import { join } from "node:path"
import { rename } from "node:fs/promises"

export interface Command {
  name: string
  run: string
  desc?: string
  tags?: string[]
}

export const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

export const registryPath = () =>
  process.env.CMDS_FILE ??
  join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "cmds", "commands.toml")

export interface Registry {
  path: string
  header: string
  commands: Command[]
}

export async function load(path = registryPath()): Promise<Registry> {
  const file = Bun.file(path)
  const text = (await file.exists()) ? await file.text() : ""
  const data = Bun.TOML.parse(text) as { commands?: Record<string, Partial<Command>> }
  const commands = Object.entries(data.commands ?? {})
    .filter(([name, c]) => NAME_RE.test(name) && typeof c?.run === "string")
    .map(([name, c]) => ({
      name,
      run: c.run!,
      desc: typeof c.desc === "string" ? c.desc : undefined,
      tags: Array.isArray(c.tags) ? c.tags.map(String) : undefined,
    }))
  return { path, header: extractHeader(text), commands }
}

/** Leading contiguous comment block (stops at the first blank or non-comment line). */
function extractHeader(text: string): string {
  const lines: string[] = []
  for (const line of text.split("\n")) {
    if (!line.startsWith("#")) break
    lines.push(line)
  }
  return lines.join("\n")
}

export function validate(cmd: Command, all: Command[], originalName?: string): string | null {
  if (!cmd.name) return "Name is required"
  if (!NAME_RE.test(cmd.name)) return "Name may only use letters, digits, _ . - (not starting with . or -)"
  if (cmd.name !== originalName && all.some((c) => c.name === cmd.name)) return `"${cmd.name}" already exists`
  if (!cmd.run.trim()) return "Run command is required"
  return null
}

function str(s: string): string {
  if (!s.includes("'") && !s.includes("\n") && s.includes('"')) return `'${s}'`
  return JSON.stringify(s)
}

export function serialize(reg: Registry): string {
  const groups = new Map<string, Command[]>()
  for (const c of reg.commands) {
    const key = c.tags?.[0] ?? "misc"
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  const out: string[] = []
  if (reg.header) out.push(reg.header, "")
  for (const [group, cmds] of groups) {
    out.push(`# ── ${group} ${"─".repeat(Math.max(3, 56 - group.length))}`)
    for (const c of cmds) {
      out.push(`[commands.${c.name}]`, `run  = ${str(c.run)}`)
      if (c.desc) out.push(`desc = ${str(c.desc)}`)
      if (c.tags?.length) out.push(`tags = [${c.tags.map(str).join(", ")}]`)
      out.push("")
    }
  }
  return out.join("\n")
}

export async function save(reg: Registry): Promise<void> {
  const text = serialize(reg)
  Bun.TOML.parse(text) // never write a file we can't read back
  const tmp = `${reg.path}.tmp`
  await Bun.write(tmp, text)
  await rename(tmp, reg.path)
}
