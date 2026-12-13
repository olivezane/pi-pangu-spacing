import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readFileSync, writeFileSync } from "node:fs";
import { spaceText } from "./spacing.ts";

const configPath = new URL("./config.json", import.meta.url);
const defaults = { enabled: true, input: false, output: true, rpc: false };
type Config = typeof defaults;
type Store = { read(): unknown; write(config: Config): void };

const state = (on: boolean) => on ? "开" : "关";

function subcommands(config: Config, prefix = "") {
	const query = prefix.trim().toLowerCase();
	const items = [
		{ value: "status", description: `查看设置（总开关当前${state(config.enabled)}）` },
		{ value: "on", description: "开启总开关" },
		{ value: "off", description: "关闭总开关" },
		{ value: "input", description: `切换输入排版（当前${state(config.input)}）` },
		{ value: "output", description: `切换回复排版（当前${state(config.output)}）` },
		{ value: "rpc", description: `切换 RPC 排版（当前${state(config.rpc)}）` },
	];
	return items.filter(({ value, description }) =>
		value.startsWith(query) || (/[\u4e00-\u9fff]/.test(query) && description.split("（")[0].includes(query))
	).map((item) => ({ ...item, label: item.value }));
}

function load(store: Store): Config {
	const config = { ...defaults };
	try {
		const saved = store.read();
		if (saved && typeof saved === "object") {
			for (const key of Object.keys(config) as (keyof Config)[]) {
				const value = (saved as Partial<Config>)[key];
				if (typeof value === "boolean") config[key] = value;
			}
		}
	} catch {
		// A missing or malformed file uses the same defaults as a fresh install.
	}
	return config;
}

function status(config: Config) {
	return `中英文间距　总开关 ${state(config.enabled)}　输入 ${state(config.input)}　回复 ${state(config.output)}　RPC ${state(config.rpc)}`;
}

export function registerSpacing(pi: ExtensionAPI, store: Store) {
	const config = load(store);

	pi.registerCommand("pangu", {
		description: "切换中英文间距总开关，按 ↓ 选择子命令",
		getArgumentCompletions(prefix) {
			const matches = subcommands(config, prefix);
			return matches.length ? matches : null;
		},
		async handler(args, ctx) {
			const command = args.trim().toLowerCase();
			switch (command) {
				case "": config.enabled = !config.enabled; break;
				case "on": config.enabled = true; break;
				case "off": config.enabled = false; break;
				case "input":
				case "output":
				case "rpc":
					config[command] = !config[command];
					break;
				case "status":
					ctx.ui.notify(status(config), "info");
					return;
				default:
					ctx.ui.notify("/pangu [on | off | status | input | output | rpc]", "warning");
					return;
			}
			try {
				store.write(config);
			} catch {
				ctx.ui.notify(status(config) + "。无法保存设置，本次更改只在当前会话生效。", "warning");
				return;
			}
			ctx.ui.notify(status(config), "info");
		},
	});

	// Pi routes Tab through its file-completion gate after a command and a space.
	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== "tui") return;
		ctx.ui.addAutocompleteProvider((current) => ({
			async getSuggestions(lines, line, col, options) {
				const before = lines[line].slice(0, col).trimStart();
				if (line === 0 && options.force && before.startsWith("/pangu ")) {
					return current.getSuggestions(lines, line, col, { ...options, force: false });
				}
				const result = await current.getSuggestions(lines, line, col, options);
				if (line !== 0 || before !== "/pangu" || !result?.items.some((item) => item.value === "pangu")) {
					return result;
				}
				const choices = subcommands(config).map(({ value, description }) => ({
					value: `pangu ${value}`, label: `pangu ${value}`, description,
				}));
				return { ...result, items: [...result.items, ...choices] };
			},
			applyCompletion: current.applyCompletion.bind(current),
			shouldTriggerFileCompletion(lines, line, col) {
				if (line === 0 && lines[line].slice(0, col).trimStart().startsWith("/pangu ")) return true;
				return current.shouldTriggerFileCompletion?.(lines, line, col) ?? true;
			},
		}));
	});

	pi.on("input", (event, ctx) => {
		const { text, source } = event;
		if (!config.enabled || !config.input || source === "extension" ||
			(!config.rpc && (source === "rpc" || ctx.mode === "rpc")) ||
			!text || /^[\/!]/.test(text)) return { action: "continue" };

		const spaced = spaceText(text);
		return spaced === text ? { action: "continue" } : { action: "transform", text: spaced };
	});

	pi.on("message_end", (event, ctx) => {
		if (!config.enabled || !config.output || (ctx.mode === "rpc" && !config.rpc)) return;
		const { message } = event;
		if (message.role !== "assistant" || !Array.isArray(message.content)) return;

		let changed = false;
		const content = message.content.map((block) => {
			if (block.type !== "text" || typeof block.text !== "string") return block;
			const text = spaceText(block.text);
			if (text === block.text) return block;
			changed = true;
			return { ...block, text };
		});
		if (changed) return { message: { ...message, content } };
	});
}

export default function (pi: ExtensionAPI) {
	registerSpacing(pi, {
		read: () => JSON.parse(readFileSync(configPath, "utf8")),
		write: (config) => writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n"),
	});
}
