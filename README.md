# cmds

A terminal UI for managing shell commands, built with [OpenTUI](https://opentui.com) and Bun.

```
╭─ 󰘳 cmds ──────────────────────────────────────────────────────────╮
│   press / to search                                    #all  12/12 │
╰────────────────────────────────────────────────────────────────────╯
╭─ Commands 3/12 ─────────────────────╮╭─ Details ───────────────────╮
│   build   Build the project         ││  dev                        │
│ ▌ dev     Start the dev server      ││  Start the dev server       │
│   lg      Lazygit TUI               ││  RUN   $ npm run dev        │
╰─────────────────────────────────────╯╰─────────────────────────────╯
 ↵ run   / search   a add   e edit   y duplicate   d delete   ⇥ tag   q quit
```

## Usage

From the project root with [Bun](https://bun.sh) installed:

```sh
bun install --frozen-lockfile
bun run dev
```

Press `a` to add a command. To use the CLI examples below from any directory,
add this function to your shell configuration, replacing the path with your checkout:

```sh
cmds-tui() { bun /path/to/cmds/src/main.ts "$@"; }
```

| Key | Action |
|---|---|
| `↵` | Send the selected command to stdout or a shell wrapper |
| `j` `k` / `↑` `↓` | Move · `g` / `G` top / bottom · `ctrl-d` / `ctrl-u` half page |
| `/` | Fuzzy search (`esc` to leave, `↵` selects) |
| `⇥` / `⇧⇥` | Cycle tag filter |
| `a` · `e` · `y` · `d` | Add · edit · duplicate · delete |
| `v` | Show / hide the selected command in the agent dictionary |
| `o` | Open `commands.toml` in `$EDITOR` |
| `?` | Help screen |
| `q` / `esc` | Quit (`esc` clears the search first) |

## Help & docs

- **In the app:** press `?` for a scrollable help screen (what it does, every key, file locations, version).
- **CLI:** `cmds-tui --help` prints the same reference; `cmds-tui --version` prints the version.
- **This README** covers setup and internals; **[CHANGELOG.md](CHANGELOG.md)** lists what each version added.

Key docs live in one place, `src/meta.ts`, so the help screen and `--help` never drift apart.

## Versioning

[SemVer](https://semver.org/). The version is `version` in `package.json` and is read at runtime
(shown in the header, help screen and `--version`). To release:

1. Move items from `## [Unreleased]` in `CHANGELOG.md` into a new `## [x.y.z] — date` section.
2. Bump `version` in `package.json`.
3. Commit and tag: `git tag vX.Y.Z`.

Bump **patch** for fixes, **minor** for new features/keys, **major** for registry format changes.

## Registry

`$CMDS_FILE` overrides the default `$XDG_CONFIG_HOME/cmds/commands.toml`
(`~/.config/cmds/commands.toml` when `XDG_CONFIG_HOME` is unset).
Use a dedicated directory outside your checkout. Saving or syncing writes
`AGENTS.md` beside the registry and can replace an existing file there.

```toml
[commands.dev]
run  = "npm run dev"     # required
desc = "Start dev"       # optional
tags = ["node"]          # optional; first tag decides the section when saved
agent = false            # optional; hide from the agent dictionary
```

The leading comment block of the file is preserved
when the TUI saves; entries are regrouped into `# ── tag ──` sections.

## Run handoff

Aliases often `cd` or change env, which a child process can't do to its parent shell.
So `cmds-tui` doesn't execute anything itself:

- If `CMDS_OUT` is set, the chosen `run` string is written to that file.
- Otherwise it is printed to stdout after the TUI exits.

A shell wrapper can use `CMDS_OUT` to run a selection in the current shell.
Shell wrappers and alias generation are optional and are not bundled.
Only execute commands from a trusted registry.

## For agents (OpenCode)

`cmds-tui --sync` regenerates the dictionary after manual edits. The TUI also
regenerates it on save. Review the file before adding it to your agent's instructions.

Commands are included by default. `agent = false` (or `v` in the TUI) hides
an entry from the dictionary and `cmds-tui --list`. It remains readable through
`--list --all`, `--get <name>` and the registry itself. Keep secrets out of
commands and descriptions. Reference environment variables by name instead.

## Development

```sh
bun install
bun run dev        # run the TUI against your real registry
bun test           # registry round-trip tests
bun run typecheck
```

## Layout

```
src/main.ts       UI: layout, render, modes (normal/search/form/confirm), keys
src/registry.ts   load / validate / serialize / atomic save of commands.toml
src/fuzzy.ts      token-based fuzzy filter
src/theme.ts      One Dark palette
src/meta.ts       version, about text, key docs (help screen + --help)
```
