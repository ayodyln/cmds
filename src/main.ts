#!/usr/bin/env bun
import {
  BoxRenderable,
  InputRenderable,
  InputRenderableEvents,
  StyledText,
  TextRenderable,
  bg,
  bold,
  createCliRenderer,
  fg,
  type KeyEvent,
} from "@opentui/core"
import { filter } from "./fuzzy"
import { ABOUT, FILES, KEY_SECTIONS, VERSION, cliHelp } from "./meta"
import { agentCommands, compactList, load, save, syncAgentDoc, validate, type Command, type Registry } from "./registry"
import { C } from "./theme"

// ── non-interactive CLI (used by agents and the zsh function) ─
const [arg, arg2] = process.argv.slice(2)
if (arg) {
  const out = (s: string) => (console.log(s), process.exit(0))
  if (arg === "--version" || arg === "-v") out(VERSION)
  if (arg === "--help" || arg === "-h") out(cliHelp())
  if (arg === "--list") {
    const r = await load()
    out(compactList(arg2 === "--all" ? r.commands : agentCommands(r)))
  }
  if (arg === "--get") {
    const c = (await load()).commands.find((x) => x.name === arg2)
    if (!c) (console.error(`cmds-tui: no command '${arg2 ?? ""}'`), process.exit(1))
    out(c.run)
  }
  if (arg === "--sync") out(await syncAgentDoc(await load()))
  console.error(`cmds-tui: unknown option '${arg}' (try --help)`)
  process.exit(1)
}

type Chunk = ReturnType<ReturnType<typeof fg>>
type Mode = "normal" | "search" | "form" | "confirm" | "help"

let reg: Registry = await load()
let mode: Mode = "normal"
let query = ""
let tagIdx = 0
let sel = 0
let scroll = 0
let status: { text: string; color: string } | null = null
let statusTimer: Timer | undefined

const renderer = await createCliRenderer({ exitOnCtrlC: true, backgroundColor: C.bg })

// ── layout ────────────────────────────────────────────────────
const app = new BoxRenderable(renderer, {
  width: "100%",
  height: "100%",
  flexDirection: "column",
  backgroundColor: C.bg,
  paddingX: 2,
  paddingY: 1,
  gap: 1,
})

const header = new BoxRenderable(renderer, {
  height: 3,
  flexShrink: 0,
  borderStyle: "rounded",
  borderColor: C.border,
  title: ` 󰘳 cmds v${VERSION} `,
  titleColor: C.purple,
  flexDirection: "row",
  paddingX: 2,
  gap: 2,
})
const searchIcon = new TextRenderable(renderer, { content: "", fg: C.grey })
const search = new InputRenderable(renderer, {
  flexGrow: 1,
  placeholder: "press / to search",
  textColor: C.fg,
  cursorColor: C.blue,
  backgroundColor: C.bg,
  focusedBackgroundColor: C.bg,
})
const meta = new TextRenderable(renderer, { content: "", fg: C.grey })
header.add(searchIcon)
header.add(search)
header.add(meta)

const body = new BoxRenderable(renderer, { flexGrow: 1, flexDirection: "row", gap: 2 })
const listBox = new BoxRenderable(renderer, {
  width: "52%",
  flexShrink: 0,
  borderStyle: "rounded",
  borderColor: C.border,
  title: " Commands ",
  titleColor: C.blue,
  paddingX: 1,
  paddingY: 1,
})
const listText = new TextRenderable(renderer, { content: "", width: "100%", wrapMode: "none", fg: C.fg })
listBox.add(listText)
const detailBox = new BoxRenderable(renderer, {
  flexGrow: 1,
  flexShrink: 1,
  minWidth: 0,
  borderStyle: "rounded",
  borderColor: C.border,
  title: " Details ",
  titleColor: C.cyan,
  paddingX: 3,
  paddingY: 1,
})
const detailText = new TextRenderable(renderer, { content: "", width: "100%", wrapMode: "word", fg: C.fg })
detailBox.add(detailText)
body.add(listBox)
body.add(detailBox)

const footer = new TextRenderable(renderer, { content: "", height: 1, flexShrink: 0, paddingX: 1, wrapMode: "none" })

app.add(header)
app.add(body)
app.add(footer)
renderer.root.add(app)

// ── form modal ────────────────────────────────────────────────
const FORM_W = 72
const formBox = new BoxRenderable(renderer, {
  position: "absolute",
  zIndex: 10,
  width: FORM_W,
  visible: false,
  borderStyle: "rounded",
  borderColor: C.blue,
  titleColor: C.blue,
  backgroundColor: C.panel,
  paddingX: 3,
  paddingY: 1,
  flexDirection: "column",
  gap: 1,
})
const fieldDefs = [
  { key: "name", label: "Name", hint: "alias you type, e.g. dev" },
  { key: "run", label: "Run", hint: "shell command, e.g. npm run dev" },
  { key: "desc", label: "Description", hint: "optional one-liner" },
  { key: "tags", label: "Tags", hint: "optional, comma separated" },
] as const
const fields = fieldDefs.map((d) => {
  const frame = new BoxRenderable(renderer, {
    height: 3,
    borderStyle: "rounded",
    borderColor: C.border,
    title: ` ${d.label} `,
    titleColor: C.grey,
    backgroundColor: C.bg,
    paddingX: 1,
  })
  const input = new InputRenderable(renderer, {
    width: "100%",
    placeholder: d.hint,
    textColor: C.fg,
    cursorColor: C.blue,
    backgroundColor: C.bg,
    focusedBackgroundColor: C.bg,
  })
  frame.add(input)
  formBox.add(frame)
  return { ...d, frame, input }
})

function focusField(i: number) {
  formField = i
  fields.forEach((f, j) => {
    f.frame.borderColor = j === i ? C.blue : C.border
    f.frame.titleColor = j === i ? C.blue : C.grey
  })
  fields[i]!.input.focus()
}
const formError = new TextRenderable(renderer, { content: "", fg: C.red })
formBox.add(formError)
renderer.root.add(formBox)

let formField = 0
let editing: { original?: string; insertAfter?: string } = {}

// ── confirm modal ─────────────────────────────────────────────
const confirmBox = new BoxRenderable(renderer, {
  position: "absolute",
  zIndex: 10,
  width: 48,
  visible: false,
  borderStyle: "rounded",
  borderColor: C.red,
  title: " Delete ",
  titleColor: C.red,
  backgroundColor: C.panel,
  paddingX: 3,
  paddingY: 1,
})
const confirmText = new TextRenderable(renderer, { content: "" })
confirmBox.add(confirmText)
renderer.root.add(confirmBox)

// ── help modal ────────────────────────────────────────────────
const HELP_W = 76
const helpBox = new BoxRenderable(renderer, {
  position: "absolute",
  zIndex: 20,
  width: HELP_W,
  visible: false,
  borderStyle: "rounded",
  borderColor: C.purple,
  title: ` Help · cmds v${VERSION} `,
  titleColor: C.purple,
  backgroundColor: C.panel,
  paddingX: 3,
  paddingY: 1,
})
const helpText = new TextRenderable(renderer, { content: "", width: "100%", wrapMode: "none" })
helpBox.add(helpText)
renderer.root.add(helpBox)

let helpScroll = 0
const helpLines: Chunk[][] = [
  [bold(fg(C.blue)("What it does"))],
  ...ABOUT.map((l) => [fg(C.fg)(l)]),
  [],
  ...KEY_SECTIONS.flatMap((s) => [
    [bold(fg(C.blue)(s.title))],
    ...s.keys.map(([k, d]) => [fg(C.yellow)("  " + k.padEnd(20)), fg(C.fg)(d)]),
    [],
  ]),
  [bold(fg(C.blue)("Files"))],
  ...FILES.map(([k, d]) => [fg(C.cyan)("  " + k.padEnd(10)), fg(C.grey)(d)]),
  [],
  [fg(C.grey)(`cmds v${VERSION} · see CHANGELOG.md for what changed`)],
]

// ── helpers ───────────────────────────────────────────────────
const styled = (chunks: Chunk[]) => new StyledText(chunks)
const trunc = (s: string, n: number) => (n <= 0 ? "" : s.length > n ? s.slice(0, Math.max(0, n - 1)) + "…" : s)
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - s.length))

const allTags = () => ["all", ...[...new Set(reg.commands.flatMap((c) => c.tags ?? []))].sort()]
const currentTag = () => allTags()[tagIdx % allTags().length] ?? "all"

function visibleCommands(): Command[] {
  const tag = currentTag()
  const byTag = tag === "all" ? reg.commands : reg.commands.filter((c) => c.tags?.includes(tag))
  return query ? filter(byTag, query) : [...byTag].sort((a, b) => a.name.localeCompare(b.name))
}

const selected = (): Command | undefined => visibleCommands()[sel]

function flash(text: string, color: string = C.green) {
  status = { text, color }
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => {
    status = null
    render()
  }, 2500)
  render()
}

/** Items that fit in the list: inner height (minus border + padding), 3 lines per item. */
function pageSize() {
  const inner = (listBox.height || renderer.height - 10) - 4
  return Math.max(1, Math.floor((inner + 1) / 3))
}

function center(box: BoxRenderable, w: number, h: number) {
  box.left = Math.max(0, Math.floor((renderer.width - w) / 2))
  box.top = Math.max(0, Math.floor((renderer.height - h) / 2) - 1)
}

// ── render ────────────────────────────────────────────────────
function render() {
  const list = visibleCommands()
  sel = Math.max(0, Math.min(sel, list.length - 1))

  const rows = pageSize()
  const innerW = Math.max(10, (listBox.width || Math.floor(renderer.width * 0.5)) - 4)
  if (sel < scroll) scroll = sel
  if (sel >= scroll + rows) scroll = sel - rows + 1
  scroll = Math.max(0, Math.min(scroll, Math.max(0, list.length - rows)))

  // Each item is two lines (name, then description) followed by a spacer line.
  const chunks: Chunk[] = []
  if (!list.length) {
    chunks.push(fg(C.grey)(query ? `  no matches for "${query}"` : "  no commands yet — press a to add one"))
  }
  const lineW = innerW - 3
  list.slice(scroll, scroll + rows).forEach((c, i) => {
    const isSel = scroll + i === sel
    const name = pad(trunc(c.name, lineW), lineW)
    const desc = pad(trunc(c.desc ?? c.run, lineW), lineW)
    if (i > 0) chunks.push(fg(C.fg)("\n\n"))
    if (isSel) {
      chunks.push(
        bg(C.sel)(fg(C.blue)(" ▌ ")),
        bg(C.sel)(bold(fg(C.blue)(name))),
        fg(C.fg)("\n"),
        bg(C.sel)(fg(C.blue)(" ▌ ")),
        bg(C.sel)(fg(C.fg)(desc)),
      )
    } else {
      chunks.push(fg(C.fg)("   "), fg(C.purple)(name), fg(C.fg)("\n   "), fg(C.grey)(desc))
    }
  })
  listText.content = styled(chunks)
  listBox.title = list.length ? ` Commands ${sel + 1}/${list.length} ` : " Commands "

  const c = list[sel]
  if (c) {
    const d: Chunk[] = [
      bold(fg(C.blue)(c.name)),
      fg(C.fg)("\n" + (c.desc ? c.desc : "")),
      fg(C.grey)("\n\nRUN\n"),
      fg(C.green)("$ "),
      fg(C.fg)(c.run),
    ]
    if (c.tags?.length) d.push(fg(C.grey)("\n\nTAGS\n"), fg(C.cyan)(c.tags.map((t) => "#" + t).join("  ")))
    d.push(
      fg(C.grey)("\n\nAGENTS\n"),
      c.agent === false ? fg(C.yellow)("hidden from agent dictionary") : fg(C.green)("visible to agents"),
      fg(C.grey)("  (v to toggle)"),
    )
    d.push(fg(C.grey)("\n\nIn any shell, type "), fg(C.yellow)(c.name), fg(C.grey)(" to run it."))
    detailText.content = styled(d)
  } else {
    detailText.content = styled([fg(C.grey)("Nothing selected")])
  }

  const tag = currentTag()
  meta.content = styled([
    fg(tag === "all" ? C.grey : C.cyan)(`#${tag}`),
    fg(C.grey)(`  ${list.length}/${reg.commands.length}`),
  ])
  searchIcon.fg = mode === "search" ? C.blue : C.grey
  header.borderColor = mode === "search" ? C.blue : C.border

  footer.content = styled(footerChunks())
}

function footerChunks(): Chunk[] {
  if (status) return [fg(status.color)(status.text)]
  const keys: Record<Mode, [string, string][]> = {
    normal: [["↵", "run"], ["/", "search"], ["a", "add"], ["e", "edit"], ["y", "duplicate"], ["d", "delete"], ["v", "agent"], ["⇥", "tag"], ["o", "open toml"], ["?", "help"], ["q", "quit"]],
    search: [["↵", "run"], ["↑↓", "move"], ["⇥", "tag"], ["esc", "done"]],
    form: [["⇥", "next field"], ["↵", "save"], ["esc", "cancel"]],
    confirm: [["y", "delete"], ["n", "cancel"]],
    help: [["j k", "scroll"], ["? esc q", "close"]],
  }
  // On narrow terminals drop the least important hints first; help/quit always stay.
  let items = keys[mode]
  const dropOrder = ["duplicate", "open toml", "agent", "tag", "delete", "edit", "add"]
  const width = (list: [string, string][]) => list.reduce((n, [k, l]) => n + k.length + l.length + 4, 0)
  for (const label of dropOrder) {
    if (width(items) <= renderer.width - 8) break
    items = items.filter(([, l]) => l !== label)
  }
  return items.flatMap(([k, label], i) => [fg(C.blue)((i ? "   " : "") + k), fg(C.grey)(" " + label)])
}

// ── actions ───────────────────────────────────────────────────
async function quit(cmd?: string) {
  renderer.destroy()
  await renderer.closed
  if (cmd) {
    if (process.env.CMDS_OUT) await Bun.write(process.env.CMDS_OUT, cmd)
    else console.log(cmd)
  }
  process.exit(0)
}

function setMode(m: Mode) {
  mode = m
  if (m === "search") search.focus()
  else search.blur()
  render()
}

function openForm(kind: "add" | "edit" | "dup") {
  const c = selected()
  if (kind !== "add" && !c) return
  const src: Partial<Command> = kind === "add" ? {} : { ...c! }
  if (kind === "dup") src.name = `${c!.name}-copy`
  editing = kind === "edit" ? { original: c!.name } : kind === "dup" ? { insertAfter: c!.name } : {}
  formBox.title = { add: " New command ", edit: ` Edit ${c?.name} `, dup: ` Duplicate ${c?.name} ` }[kind]
  fields[0]!.input.value = src.name ?? ""
  fields[1]!.input.value = src.run ?? ""
  fields[2]!.input.value = src.desc ?? ""
  fields[3]!.input.value = (src.tags ?? []).join(", ")
  formError.content = ""
  center(formBox, FORM_W, 22)
  formBox.visible = true
  focusField(0)
  mode = "form"
  render()
}

function closeForm() {
  formBox.visible = false
  fields.forEach((f) => f.input.blur())
  setMode("normal")
}

async function submitForm() {
  const [name, run, desc, tags] = fields.map((f) => f.input.value.trim())
  const cmd: Command = {
    name: name!,
    run: run!,
    desc: desc || undefined,
    tags: tags ? tags.split(/[,\s]+/).filter(Boolean) : undefined,
  }
  const source = reg.commands.find((c) => c.name === (editing.original ?? editing.insertAfter))
  if (source?.agent === false) cmd.agent = false
  const err = validate(cmd, reg.commands, editing.original)
  if (err) {
    formError.content = "✖ " + err
    return
  }
  const next = [...reg.commands]
  if (editing.original) next[next.findIndex((c) => c.name === editing.original)] = cmd
  else if (editing.insertAfter) next.splice(next.findIndex((c) => c.name === editing.insertAfter) + 1, 0, cmd)
  else next.push(cmd)
  try {
    await save({ ...reg, commands: next })
  } catch (e) {
    formError.content = `✖ could not save: ${(e as Error).message}`
    return
  }
  reg.commands = next
  closeForm()
  query = ""
  search.value = ""
  tagIdx = 0
  sel = Math.max(0, visibleCommands().findIndex((c) => c.name === cmd.name))
  flash(`✔ saved ${cmd.name}`)
}

function openConfirm() {
  const c = selected()
  if (!c) return
  confirmText.content = styled([
    fg(C.fg)("Delete "),
    bold(fg(C.yellow)(c.name)),
    fg(C.fg)("?\n\n"),
    fg(C.red)("y"),
    fg(C.grey)(" yes   "),
    fg(C.blue)("n"),
    fg(C.grey)(" no"),
  ])
  center(confirmBox, 48, 7)
  confirmBox.visible = true
  setMode("confirm")
}

async function confirmDelete() {
  const c = selected()
  confirmBox.visible = false
  if (!c) return setMode("normal")
  const next = reg.commands.filter((x) => x.name !== c.name)
  try {
    await save({ ...reg, commands: next })
    reg.commands = next
    setMode("normal")
    flash(`✔ deleted ${c.name}`, C.yellow)
  } catch (e) {
    setMode("normal")
    flash(`✖ ${(e as Error).message}`, C.red)
  }
}

async function toggleAgent() {
  const c = selected()
  if (!c) return
  const updated: Command = { ...c }
  if (c.agent === false) delete updated.agent
  else updated.agent = false
  const next = reg.commands.map((x) => (x.name === c.name ? updated : x))
  try {
    await save({ ...reg, commands: next })
    reg.commands = next
    flash(updated.agent === false ? `✔ ${c.name} hidden from agents` : `✔ ${c.name} visible to agents`)
  } catch (e) {
    flash(`✖ ${(e as Error).message}`, C.red)
  }
}

async function openEditor() {
  await renderer.suspend()
  Bun.spawnSync(["sh", "-c", `\${EDITOR:-nvim} "$1"`, "sh", reg.path], {
    stdio: ["inherit", "inherit", "inherit"],
  })
  await renderer.resume()
  try {
    reg = await load(reg.path)
    await syncAgentDoc(reg)
    flash("✔ reloaded commands.toml")
  } catch (e) {
    flash(`✖ ${(e as Error).message}`, C.red)
  }
}

function renderHelp() {
  const h = Math.min(helpLines.length + 4, renderer.height - 2)
  const rows = Math.max(1, h - 4)
  helpScroll = Math.max(0, Math.min(helpScroll, helpLines.length - rows))
  const chunks: Chunk[] = []
  helpLines.slice(helpScroll, helpScroll + rows).forEach((line, i) => {
    if (i > 0) chunks.push(fg(C.fg)("\n"))
    chunks.push(...line)
  })
  helpText.content = styled(chunks)
  helpBox.height = h
  const more = helpScroll + rows < helpLines.length
  helpBox.title = ` Help · cmds v${VERSION}${more || helpScroll ? ` · ${helpScroll + 1}-${helpScroll + rows}/${helpLines.length}` : ""} `
  center(helpBox, HELP_W, h)
}

function toggleHelp(open: boolean) {
  helpBox.visible = open
  if (open) {
    helpScroll = 0
    renderHelp()
  }
  setMode(open ? "help" : "normal")
}

function move(delta: number) {
  sel = Math.max(0, Math.min(sel + delta, visibleCommands().length - 1))
  render()
}

function cycleTag(delta: number) {
  const n = allTags().length
  tagIdx = (tagIdx + delta + n) % n
  sel = 0
  render()
}

function runSelected() {
  const c = selected()
  if (c) void quit(c.run)
}

// ── input ─────────────────────────────────────────────────────
search.on(InputRenderableEvents.INPUT, (value: string) => {
  query = value
  sel = 0
  render()
})

renderer.keyInput.on("keypress", (key: KeyEvent) => {
  const consume = () => key.preventDefault()
  const halfPage = Math.max(1, Math.floor(pageSize() / 2))

  if (mode === "form") {
    if (key.name === "escape") return consume(), closeForm()
    if (key.name === "return" || (key.ctrl && key.name === "s")) return consume(), void submitForm()
    if (key.name === "tab") {
      consume()
      focusField((formField + (key.shift ? -1 : 1) + fields.length) % fields.length)
    }
    return
  }

  if (mode === "help") {
    consume()
    if (key.name === "escape" || key.name === "q" || key.sequence === "?") toggleHelp(false)
    else if (key.name === "j" || key.name === "down") (helpScroll++, renderHelp())
    else if (key.name === "k" || key.name === "up") (helpScroll--, renderHelp())
    return
  }

  if (mode === "confirm") {
    consume()
    if (key.name === "y") void confirmDelete()
    else if (key.name === "n" || key.name === "escape") {
      confirmBox.visible = false
      setMode("normal")
    }
    return
  }

  if (mode === "search") {
    if (key.name === "escape") return consume(), setMode("normal")
    if (key.name === "return") return consume(), runSelected()
    if (key.name === "down" || (key.ctrl && (key.name === "n" || key.name === "j"))) return consume(), move(1)
    if (key.name === "up" || (key.ctrl && (key.name === "p" || key.name === "k"))) return consume(), move(-1)
    if (key.name === "tab") return consume(), cycleTag(key.shift ? -1 : 1)
    return
  }

  consume()
  if (key.sequence === "?") return toggleHelp(true)
  switch (key.name) {
    case "q":
      return void quit()
    case "escape":
      if (query) {
        query = ""
        search.value = ""
        render()
      } else void quit()
      return
    case "j":
    case "down":
      return move(1)
    case "k":
    case "up":
      return move(-1)
    case "d":
      return key.ctrl ? move(halfPage) : openConfirm()
    case "u":
      return key.ctrl && move(-halfPage)
    case "g":
      return move(key.shift ? Infinity : -Infinity)
    case "return":
      return runSelected()
    case "/":
    case "slash":
      return setMode("search")
    case "a":
      return openForm("add")
    case "e":
      return openForm("edit")
    case "y":
      return openForm("dup")
    case "v":
      return void toggleAgent()
    case "o":
      return void openEditor()
    case "tab":
      return cycleTag(key.shift ? -1 : 1)
  }
  if (key.sequence === "/") setMode("search")
})

renderer.on("resize", () => {
  if (mode === "help") renderHelp()
  render()
})
render()
setTimeout(render, 30) // re-render once layout has real sizes
