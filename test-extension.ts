import assert from "node:assert/strict";
import { test } from "node:test";
import { registerSpacing } from "./index.ts";

function harness(initial: unknown = {}, readOnly = false) {
	const handlers: Record<string, Function> = {};
	const notices: [string, string][] = [];
	const saved: unknown[] = [];
	let command: any;
	const pi = {
		on(name: string, callback: Function) { handlers[name] = callback; },
		registerCommand(name: string, def: unknown) { assert.equal(name, "pangu"); command = def; },
	};
	registerSpacing(pi as any, {
		read() {
			if (initial instanceof Error) throw initial;
			return initial;
		},
		write(config) {
			if (readOnly) throw new Error("Read-only");
			saved.push({ ...config });
		},
	});
	const ctx = { mode: "tui", ui: { notify: (text: string, level: string) => notices.push([text, level]) } };
	return {
		notices, saved, command, start: handlers.session_start,
		run: (args: string) => command.handler(args, ctx),
		input: (text = "你好world", source = "interactive", mode = "tui") =>
			handlers.input({ text, source, images: [] }, { ...ctx, mode }),
		end: (message = reply, mode = "tui") => handlers.message_end({ message }, { ...ctx, mode }),
	};
}

const reply = {
	role: "assistant",
	timestamp: 123,
	content: [
		{ type: "thinking", thinking: "思考中thinking" },
		{ type: "text", text: "中文**API**接口", textSignature: "sig" },
		{ type: "toolCall", id: "t1", name: "read", arguments: { path: "中文API" } },
		{ type: "text", text: "原文" },
	],
};

test("old settings and invalid or missing keys use safe defaults", async () => {
	for (const initial of [{ enabled: true }, { input: "true" }, null, new Error("missing")]) {
		const h = harness(initial);
		assert.deepEqual(await h.input(), { action: "continue" });
		assert.equal((await h.end()).message.content[1].text, "中文 **API** 接口");
		assert.equal(await h.end(reply, "rpc"), undefined);
		assert.equal(h.saved.length, 0);
	}
	assert.equal(await harness({ enabled: false }).end(), undefined);
});

test("only changed text blocks are replaced", async () => {
	const h = harness();
	const { message } = await h.end();
	assert.equal(message.timestamp, 123);
	assert.deepEqual(message.content[1], { ...reply.content[1], text: "中文 **API** 接口" });
	for (const i of [0, 2, 3]) assert.equal(message.content[i], reply.content[i]);
	assert.equal(reply.content[1].text, "中文**API**接口");
	assert.equal(await h.end(message), undefined);
	for (const role of ["toolResult", "user", "custom"]) {
		assert.equal(await h.end({ ...reply, role }), undefined);
	}
});

test("input is opt-in and skips commands, extension messages and unchanged text", async () => {
	const h = harness();
	await h.run("input");
	assert.deepEqual(await h.input(), { action: "transform", text: "你好 world" });
	for (const text of ["/命令API", "!echo 中文API", "你好 world", "", '{"中文API":1}']) {
		assert.deepEqual(await h.input(text), { action: "continue" });
	}
	assert.deepEqual(await h.input("中文API", "extension"), { action: "continue" });
	await h.run("output");
	assert.equal(await h.end(), undefined);
	assert.deepEqual(h.saved.at(-1), { enabled: true, input: true, output: false, rpc: false });
	assert.deepEqual(await harness(h.saved.at(-1)).input(), { action: "transform", text: "你好 world" });
});

test("RPC respects both the transport and the direction settings", async () => {
	const h = harness({ input: true });
	assert.deepEqual(await h.input("中文API", "rpc"), { action: "continue" });
	assert.deepEqual(await h.input("中文API", "interactive", "rpc"), { action: "continue" });
	await h.run("rpc");
	assert.deepEqual(await h.input("中文API", "rpc", "rpc"), { action: "transform", text: "中文 API" });
	assert.ok(await h.end(reply, "rpc"));
	await h.run("input");
	assert.deepEqual(await h.input("中文API", "rpc", "rpc"), { action: "continue" });
});

test("master switch keeps direction settings and supports explicit on/off", async () => {
	const h = harness({ input: true });
	for (const arg of ["", "off"]) {
		await h.run(arg);
		assert.deepEqual(await h.input(), { action: "continue" });
		assert.equal(await h.end(), undefined);
	}
	await h.run("on");
	await h.run("on");
	assert.ok(await h.end());
	assert.equal((await h.input()).action, "transform");
});

test("status and invalid arguments never write settings", async () => {
	const h = harness();
	await h.run("status");
	assert.match(h.notices[0][0], /输入 关.*回复 开/);
	await h.run("oops");
	assert.equal(h.notices[1][1], "warning");
	assert.equal(h.saved.length, 0);
});

test("subcommands show live settings and accept English prefixes and Chinese keywords", async () => {
	const h = harness();
	const complete = h.command.getArgumentCompletions;
	assert.deepEqual(complete("").map((item: { value: string }) => item.value),
		["status", "on", "off", "input", "output", "rpc"]);
	assert.equal(complete("  ST")[0].value, "status");
	assert.equal(complete("回复")[0].value, "output");
	assert.equal(complete("missing"), null);
	assert.match(complete("输入")[0].description, /当前关/);
	assert.equal(h.saved.length, 0);
	await h.run("input");
	assert.match(complete("in")[0].description, /当前开/);
	assert.equal(h.saved.length, 1);
});

test("TUI offers full commands and routes Tab after /pangu to argument completion", async () => {
	const h = harness();
	let provider: any;
	const base = {
		getSuggestions([text]: string[], _line: number, _col: number, options: { force: boolean }) {
			if (options.force) return { items: [{ value: "file" }] };
			if (text.startsWith("/pangu ")) {
				const prefix = text.slice(7);
				return { prefix, items: h.command.getArgumentCompletions(prefix) };
			}
			return { prefix: text, items: [{ value: text.slice(1) }] };
		},
		applyCompletion() {},
		shouldTriggerFileCompletion() { return false; },
	};
	const ui = { addAutocompleteProvider(wrap: Function) { provider = wrap(base); } };
	await h.start({}, { mode: "rpc", ui });
	assert.equal(typeof provider, "undefined");
	await h.start({}, { mode: "tui", ui });
	const suggest = (text: string, force = false) => provider.getSuggestions([text], 0, text.length, { force });
	const full = await suggest("/pangu");
	assert.equal(full.prefix, "/pangu");
	assert.equal(full.items[0].value, "pangu");
	assert.equal(full.items[1].value, "pangu status");
	assert.equal(full.items.length, 7);
	assert.equal(provider.shouldTriggerFileCompletion(["/pangu "], 0, 7), true);
	assert.equal((await suggest("/pangu ", true)).items.length, 6);
	assert.equal((await suggest("/pangu ou", true)).items[0].value, "output");
	assert.equal(provider.shouldTriggerFileCompletion(["/other "], 0, 7), false);
	assert.equal((await suggest("/other ", true)).items[0].value, "file");
	assert.equal((await suggest("/pan")).items.length, 1);
	assert.equal(h.saved.length, 0);
});

test("read-only storage warns and keeps the in-memory setting", async () => {
	const h = harness({}, true);
	await h.run("off");
	assert.equal(h.notices[0][1], "warning");
	assert.equal(await h.end(), undefined);
});
