import pkg from "../package.json"

export const NAME = "cmds"
export const VERSION: string = pkg.version

export const ABOUT = [
  "A home for the shell commands you use every day.",
  "Browse, search and edit your local commands.toml registry.",
  "Select a command to print it or pass it to a shell wrapper.",
  "Share selected commands with agents through a generated dictionary.",
]

/** Single source for key docs: used by the in-app help screen and `--help`. */
export const KEY_SECTIONS: { title: string; keys: [string, string][] }[] = [
  {
    title: "Browse",
    keys: [
      ["↵", "send the selected command to stdout or the shell wrapper"],
      ["j k  ↑ ↓", "move selection"],
      ["g  G", "jump to top / bottom"],
      ["ctrl-d  ctrl-u", "half page down / up"],
      ["⇥  ⇧⇥", "cycle tag filter"],
      ["q  esc", "quit (esc clears search first)"],
    ],
  },
  {
    title: "Search",
    keys: [
      ["/", "start fuzzy search: name, desc, run, tags"],
      ["↑ ↓  ctrl-n ctrl-p", "move while typing"],
      ["↵", "send the top/selected match"],
      ["esc", "back to browsing (query is kept)"],
    ],
  },
  {
    title: "Edit",
    keys: [
      ["a", "add a command"],
      ["e", "edit selected"],
      ["y", "duplicate selected"],
      ["d", "delete selected (asks to confirm)"],
      ["v", "show / hide selected in the agent dictionary"],
      ["o", "open commands.toml in $EDITOR"],
      ["⇥  ⇧⇥  ↵  esc", "in forms: next / prev field, save, cancel"],
    ],
  },
  {
    title: "Help",
    keys: [["?", "toggle this screen  (j/k to scroll)"]],
  },
]

export const FILES: [string, string][] = [
  ["Registry", "$CMDS_FILE  (default ~/.config/cmds/commands.toml)"],
  ["Shell", "$CMDS_OUT or stdout"],
  ["Agents", "AGENTS.md next to the registry (generated)"],
  ["Docs", "README.md · CHANGELOG.md in the project root"],
]

export function cliHelp(): string {
  const b = (s: string) => `\x1b[1m${s}\x1b[0m`
  const dim = (s: string) => `\x1b[2m${s}\x1b[0m`
  const lines = [
    `${b(`${NAME}-tui`)} ${dim(`v${VERSION}`)}`,
    "",
    ...ABOUT.map((l) => "  " + l),
    "",
    b("Usage"),
    "  cmds-tui              open the TUI",
    "  cmds-tui --help, -h   show this help",
    "  cmds-tui --version    print version",
    "  cmds-tui --list       agent-visible commands, one per line (--all for every one)",
    "  cmds-tui --get NAME   print the command for NAME",
    "  cmds-tui --sync       regenerate the agent dictionary (AGENTS.md)",
    "",
    b("Environment"),
    "  CMDS_FILE   registry path",
    "  CMDS_OUT    file to write the chosen command to (else stdout)",
    "",
  ]
  for (const s of KEY_SECTIONS) {
    lines.push(b(s.title))
    for (const [k, d] of s.keys) lines.push(`  ${k.padEnd(20)} ${dim(d)}`)
    lines.push("")
  }
  return lines.join("\n")
}
