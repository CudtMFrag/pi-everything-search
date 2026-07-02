# pi-everything-search

Pi extension: **ultra-fast file search** via [Everything](https://www.voidtools.com/) (voidtools) — replaces slow `find`/`ls`/`grep` combos.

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

## Usage

Agent automatically prefers `everything_search` over `find`/`ls`/`grep` when searching files by name, extension, or path.

**Everything search syntax in queries:**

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
