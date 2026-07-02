# pi-everything-search

Pi extension: **ultra-fast file search** via [Everything](https://www.voidtools.com/) (voidtools) — adds soft hints when agent uses slower find/ls/grep/ffind/ffgrep.

Reads NTFS MFT directly, returns results in **milliseconds** across all drives. Never misses files.

## Prerequisites

- **[Everything 1.5 alpha](https://www.voidtools.com/forum/viewtopic.php?t=9787)** running in the background
- **[es.exe](https://www.voidtools.com/support/everything/command_line_interface/)** in PATH

```powershell
scoop install everything-alpha everything-cli
```

## Install

```bash
pi install npm:pi-everything-search
```

## What it does

| Feature | Behavior |
|---------|----------|
| `everything_search` tool | Register ultra-fast file search via es.exe |
| Soft hints | Notify when agent uses fffind/ffgrep/bash find/ls/grep |
| System prompt | Tradeoff guide for file search tool selection |

Agent is gently nudged toward `everything_search` for filename/extension/path searches, but never blocked from using other tools.

## Everything search syntax

| Query            | Matches                     |
| ---------------- | --------------------------- |
| `ext:ts`         | All TypeScript files        |
| `ext:py;js`      | Python and JavaScript files |
| `*.config.*`     | Files with .config. in name |
| `test*`          | Files starting with "test"  |
| `folder:src`     | All files under src/ folders |

For regex search, set `regex: true` and provide a regex pattern.

## Development

```bash
npm install
npx biome check index.ts --write   # format + lint
npx tsc --noEmit                    # type check
```

## CI/CD

Tag push `v*` triggers GitHub Actions: Biome check + tsc → npm publish.

## License

MIT
