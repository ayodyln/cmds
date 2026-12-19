import { expect, test } from "bun:test"
import { agentDoc, agentDocPath, load, save, serialize, validate } from "./registry"

const sample = `# header line 1
# header line 2

# ── node ──
[commands.dev]
run  = "npm run dev"
desc = "Start dev"
tags = ["node"]

[commands.gh]
run  = 'cd "$HOME/a b" && nvim config'
`

test("round-trips commands and keeps the header", async () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/cmds-test-${Date.now()}.toml`
  await Bun.write(path, sample)
  const reg = await load(path)
  expect(reg.header).toBe("# header line 1\n# header line 2")
  expect(reg.commands.map((c) => c.name)).toEqual(["dev", "gh"])

  reg.commands.push({ name: "q-test", run: `echo "it's" \\ done`, tags: ["misc"] })
  await save(reg)
  const again = await load(path)
  expect(again.commands).toEqual(reg.commands)
  expect(await Bun.file(path).text()).toStartWith("# header line 1\n# header line 2\n\n# ── node")
})

test("validation", () => {
  const all = [{ name: "dev", run: "x" }]
  expect(validate({ name: "dev", run: "x" }, all)).toContain("already exists")
  expect(validate({ name: "dev", run: "y" }, all, "dev")).toBeNull()
  expect(validate({ name: "-bad", run: "x" }, all)).toContain("Name")
  expect(validate({ name: "ok", run: " " }, all)).toContain("Run")
})

test("agent dictionary excludes agent=false and is written on save", async () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/cmds-agent-${Date.now()}/commands.toml`
  await Bun.write(path, "")
  const reg = await load(path)
  reg.commands = [
    { name: "dev", run: "npm run dev", desc: "Start dev" },
    { name: "nv", run: "nvim", agent: false },
  ]
  await save(reg)
  const again = await load(path)
  expect(again.commands[1]?.agent).toBe(false)
  const doc = await Bun.file(agentDocPath(reg)).text()
  expect(doc).toBe(agentDoc(reg))
  expect(doc).toContain("- `dev`: `npm run dev` — Start dev")
  expect(doc).not.toContain("nvim")
})

test("serialize uses literal strings for double quotes", () => {
  const out = serialize({ path: "", header: "", commands: [{ name: "a", run: 'say "hi"' }] })
  expect(out).toContain(`run  = 'say "hi"'`)
})
