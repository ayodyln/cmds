# Changelog

All notable changes to `cmds` are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · Versioning: [SemVer](https://semver.org/).

The version lives in `package.json` and is shown in the app header, the `?` help
screen, and `cmds-tui --version`.

## [Unreleased]

## [0.1.1] — 2026-12-18

### Changed
- **Roomier layout** — outer margin around the app, gaps between header / panes / footer,
  more inner padding in every pane and modal.
- **Two-line list items** — name on the first line, description below, with a spacer
  between items; the selection bar spans both lines.
- **Form fields** are now bordered boxes titled with their label; the active field
  is highlighted in blue.
- **Footer adapts to width** — lower-priority key hints are hidden on narrow terminals
  (`? help` and `q quit` always stay).

## [0.1.0] — 2026-12-18

First release.

### Added
- **Registry** — `~/.config/cmds/commands.toml` (override with `$CMDS_FILE`) as the single
  source of truth. Entries: `run` (required), `desc`, `tags`.
- **Browse** — two-pane TUI (list + details) in Atom One Dark.
  Vim keys (`j`/`k`, `g`/`G`, `ctrl-d`/`ctrl-u`) and arrows.
- **Search** — `/` fuzzy search across name, description, run and tags.
- **Tag filter** — `⇥` / `⇧⇥` cycles through tags.
- **Edit** — add (`a`), edit (`e`), duplicate (`y`), delete with confirm (`d`).
  Forms validate name format, uniqueness and required `run`.
- **Safe saves** — atomic writes, verified by re-parsing; the file's header comment
  block is preserved and entries are grouped into `# ── tag ──` sections.
- **Open in editor** — `o` suspends the TUI, opens `$EDITOR`, then reloads.
- **Run handoff** — `↵` exits and writes the command to `$CMDS_OUT` (or stdout);
  an optional shell wrapper can apply `cd` and environment changes in the parent shell.
- **Help & versioning** — `?` help screen, `--help` / `--version` flags,
  version in the header, this changelog.

[Unreleased]: #unreleased
[0.1.1]: #011--2026-12-18
[0.1.0]: #010--2026-12-18
