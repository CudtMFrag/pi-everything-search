/**
 * Everything Search — 超快文件搜索 pi 扩展
 *
 * 注册 `everything_search` 工具，通过 voidtools Everything 的 es.exe CLI
 * 进行毫秒级全盘文件搜索，替代模型默认的 find/ls/grep 组合拳。
 *
 * 优势：
 * - 直接读 NTFS MFT，毫秒级返回全盘结果
 * - 不会漏文件（find+限制条件组合经常漏）
 * - 支持 Everything 搜索语法（wildcards、ext:、regex 等）
 *
 * 安装：
 *   需要 Everything 1.5+ 和 es.exe 1.1+ 在 PATH 中。
 *   Windows: scoop install everything-cli
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type ExtensionAPI, isToolCallEventType } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const execFileAsync = promisify(execFile);

interface EsJsonResult {
	name?: string;
	path: string;
	size?: number;
	date_modified?: number | string; // FILETIME number or ISO string with -date-format 1
}

interface SearchResult {
	name: string;
	path: string;
	size_bytes: number;
	date_modified: string;
}

// FILETIME epoch: 1601-01-01 to 1970-01-01 offset in 100-ns ticks
const FILETIME_EPOCH_OFFSET = 116444736000000000n;

function normalizeDate(raw: number | string | undefined): string {
	if (raw === undefined) return "unknown";
	if (typeof raw === "string") return raw; // already ISO from -date-format 1
	const ms = Number((BigInt(raw) - FILETIME_EPOCH_OFFSET) / 10000n);
	return new Date(ms).toISOString();
}

function formatBytes(bytes: number): string {
	if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
	if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
	if (bytes >= 1_024) return `${(bytes / 1_024).toFixed(1)} KB`;
	return `${bytes} B`;
}

function formatResults(results: SearchResult[], total: number): string {
	if (results.length === 0) return "No files found.";

	const header = `Found ${total} results (showing top ${results.length}):\n\n`;
	const lines = results.map((r, i) => {
		const size = r.size_bytes > 0 ? formatBytes(r.size_bytes) : "—";
		const date = r.date_modified.slice(0, 19).replace("T", " ");
		return `${i + 1}. \`${r.path}\`  (${size}, ${date})`;
	});

	return header + lines.join("\n");
}

async function runEs(args: string[], signal?: AbortSignal): Promise<EsJsonResult[]> {
	const { stdout } = await execFileAsync("es.exe", args, {
		timeout: 30000,
		signal,
		maxBuffer: 10 * 1024 * 1024, // 10 MB
	});

	const trimmed = stdout.trim();
	if (!trimmed) return [];

	return JSON.parse(trimmed) as EsJsonResult[];
}

/** Patterns that indicate a slow file-search command in bash */
const SLOW_SEARCH_RE =
	/(?:^|[|;&])\s*(?:find|grep(?:\s+.*)?\s+-[a-zA-Z]*[rR]|rg|ag|fd|ls\s+.*[-*?]|dir\s+.*\/s)\b/;

function isSlowFileSearch(command: string): boolean {
	return SLOW_SEARCH_RE.test(command);
}

export default function (pi: ExtensionAPI) {
	// ── 软提示：提醒 agent 有 everything_search ────────────
	// 不硬拦截，仅 notify 提醒 + system prompt 说明各工具 tradeoff

	pi.on("tool_call", async (event, ctx) => {
		if (event.toolName === "fffind" || event.toolName === "ffgrep") {
			ctx.ui.notify(`💡 按文件名/路径搜索？试试 everything_search（毫秒级全盘结果）`, "info");
		}

		if (isToolCallEventType("bash", event)) {
			const cmd = event.input.command?.trim() ?? "";
			if (isSlowFileSearch(cmd)) {
				ctx.ui.notify(`💡 everything_search 按文件名搜更快更准，毫秒级全盘结果`, "info");
			}
		}

		return undefined; // 永不拦截，只提醒
	});

	// ── 系统提示注入（各工具 tradeoff）──────────────────────
	pi.on("before_agent_start", async (event) => {
		return {
			systemPrompt:
				event.systemPrompt +
				"\n\n" +
				[
					"## 🔍 Windows 文件搜索（工具选择指南）",
					"",
					"- `everything_search` — 按**文件名/路径/扩展名**搜索首选。读 NTFS MFT，毫秒级全盘结果，不遗漏。",
					"- `fffind` — 项目内模糊概念搜索，带 frecency 排序。",
					"- `ffgrep` — 项目内内容搜索（grep）。",
					"- bash `rg`/`grep` — 需要复杂正则、多行上下文、或跨平台兼容时使用。",
					"",
					"按文件名/扩展名/路径找文件 → 优先 `everything_search`。",
					"查询语法：`ext:ts`, `ext:py;js`, `*.config.*`, `test*`, `folder:src`",
				].join("\n"),
		};
	});

	// ── 注册 everything_search 工具 ────────────────────────
	pi.registerTool({
		name: "everything_search",
		label: "Everything Search",
		description: `Ultra-fast file/folder search using Everything (voidtools) via es.exe CLI.
Reads NTFS MFT directly — returns results in milliseconds across ALL drives.
**Use this instead of find/ls/grep when searching for files by name, path, or extension.**
Supports Everything search syntax: wildcards (*, ?), ext: filter (ext:py;js), regex with -regex flag, etc.

Examples:
- Find all .ts files: "ext:ts"
- Find config files: "*.config.*"
- Find in specific folder: "test" with path_filter
- Regex search: pass -regex flag with regex pattern`,
		parameters: Type.Object({
			query: Type.String({
				description:
					"Everything search query. Supports wildcards (*, ?), ext: filter, and full Everything syntax",
			}),
			max_results: Type.Optional(
				Type.Number({
					description: "Maximum number of results (default: 100)",
					default: 100,
					minimum: 1,
					maximum: 1000,
				}),
			),
			path_filter: Type.Optional(
				Type.String({
					description: "Limit search to this folder. Maps to es.exe -path <folder>",
				}),
			),
			instance: Type.Optional(
				Type.String({
					description: "Everything instance name (default: 1.5a for Everything 1.5 alpha)",
					default: "1.5a",
				}),
			),
			match_case: Type.Optional(
				Type.Boolean({
					description: "Case-sensitive search (default: false)",
					default: false,
				}),
			),
			regex: Type.Optional(
				Type.Boolean({
					description: "Treat query as regex instead of literal (default: false)",
					default: false,
				}),
			),
			files_only: Type.Optional(
				Type.Boolean({
					description: "Show files only, exclude folders (default: false)",
					default: false,
				}),
			),
			sort_by: Type.Optional(
				Type.String({
					description: "Sort results by: name, path, size, date-modified (default)",
					default: "date-modified",
				}),
			),
		}),
		async execute(_toolCallId, params, signal, _onUpdate, _ctx) {
			const args: string[] = [
				"-json",
				"-name",
				"-path-column",
				"-size",
				"-date-modified",
				"-date-format",
				"1",
				"-sort",
				params.sort_by ?? "date-modified",
				"-sort-descending",
				"-n",
				String(params.max_results ?? 100),
				"-instance",
				params.instance ?? "1.5a",
			];

			if (params.path_filter) {
				args.push("-path", params.path_filter);
			}

			if (params.files_only) {
				args.push("/a-d");
			}

			if (params.regex) {
				args.push("-regex", params.query);
			} else if (params.match_case) {
				args.push("-case", params.query);
			} else {
				args.push(params.query);
			}

			try {
				const raw = await runEs(args, signal);

				const results: SearchResult[] = raw.map((r) => {
					const fname = r.name ?? r.path.split("\\").pop() ?? r.path;
					const fpath = r.name ? `${r.path}\\${r.name}` : r.path;
					return {
						name: fname,
						path: fpath,
						size_bytes: r.size ?? 0,
						date_modified: normalizeDate(r.date_modified),
					};
				});

				const text = formatResults(results, results.length);
				const hasMore = results.length >= (params.max_results ?? 100);

				return {
					content: [
						{
							type: "text" as const,
							text: hasMore
								? `${text}\n\n⚠️ Results truncated at ${
										params.max_results ?? 100
									}. Refine query or increase max_results for more.`
								: text,
						},
					],
					details: {
						count: results.length,
						truncated: hasMore,
						files: results.map((r) => ({
							name: r.name,
							path: r.path,
							size_bytes: r.size_bytes,
							date_modified: r.date_modified,
						})),
					},
				};
			} catch (err: unknown) {
				const errMsg = err instanceof Error ? err.message : String(err);

				// Check for common errors
				if (errMsg.includes("IPC not found") || errMsg.includes("Error 8")) {
					return {
						content: [
							{
								type: "text" as const,
								text: "❌ Everything is not running. Start Everything first (it runs in the system tray).",
							},
						],
						details: { count: 0, truncated: false, files: [], error: "everything_not_running" },
					};
				}

				if (
					errMsg.includes("ETIMEDOUT") ||
					errMsg.includes("killed") ||
					errMsg.includes("timed out")
				) {
					return {
						content: [
							{
								type: "text" as const,
								text: "❌ Everything search timed out (30s). Try a more specific query.",
							},
						],
						details: { count: 0, truncated: false, files: [], error: "timeout" },
					};
				}

				return {
					content: [
						{
							type: "text" as const,
							text: `❌ Everything search failed: ${errMsg}`,
						},
					],
					details: { count: 0, truncated: false, files: [], error: errMsg },
				};
			}
		},
	});
}
