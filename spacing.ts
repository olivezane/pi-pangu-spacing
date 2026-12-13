import { parse, postprocess, preprocess } from "micromark";
import { gfmStrikethrough } from "micromark-extension-gfm-strikethrough";
import pangu, { AN, CJK } from "pangu/shared";

const cjk = new RegExp("[" + CJK + "]");
const latin = new RegExp("[" + AN + "]");
const markdown = /[`*~_[<\\&]|^(?: {4}| {0,3}\t| {0,3}(?:>|#|[-+]\s|\d+[.)]\s))/m;
const extensions = [gfmStrikethrough({ singleTilde: false })];

// Match the whole literal before looking at Markdown. A URL can contain e.g. **.
const url = /(?:https?|ftp|file):\/\/(?:[^\s<>"'`()，。；！？、）】]|\([^\s()]*\))+/;
const quotedPath = /"[^"\r\n]*[\\/][^"\r\n]*"|'[^'\r\n]*[\\/][^'\r\n]*'/;
// A leading instruction such as 打开src/index.ts is outside the path.
const pathStart = /(?:[A-Za-z]:[\\/]|\\\\|(?:\.{1,2}|~)[\\/]|(?<!\S)(?!(?:打开|读取|查看|运行)[a-z])[\p{L}\p{N}_.-]+[\\/]|(?<![\w.-])[\w.-]+[\\/]|\/)/u;
const pathTail = /[^\s<>"'`*，。；！？、：（）【】()[\]{}]+/;
const object = /\{[ \t]*"[^{}\r\n]*\}/;
const literals = new RegExp([
	url.source, quotedPath.source, pathStart.source + pathTail.source, object.source, "·",
].join("|"), "giu");
const protectedTokens = new Set([
	"codeFenced", "codeIndented", "definition", "resource", "reference",
	"autolink", "htmlFlow", "htmlText", "characterEscape", "characterReference",
]);
const emphasis = new Set(["emphasis", "strong", "strikethrough"]);

function crosses(a: string, b: string): boolean {
	return !!a && !!b && ((cjk.test(a) && latin.test(b)) || (latin.test(a) && cjk.test(b)));
}

function isJson(text: string): boolean {
	if (!/^\s*[\[{"]/.test(text)) return false;
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}

function format(text: string): string {
	const matches = text.matchAll(literals);
	let literal = matches.next().value;
	let result = "";
	let cursor = 0;

	// Edits are ordered by source offset. Everything between edits is copied verbatim.
	function replace(start: number, end: number, value: string) {
		result += text.slice(cursor, start) + value;
		cursor = end;
	}

	function advance(offset: number) {
		while (literal && literal.index + literal[0].length <= offset) literal = matches.next().value;
	}

	function insert(offset: number) {
		advance(offset);
		if (!literal || literal.index >= offset) replace(offset, offset, " ");
	}

	function prose(start: number, end: number) {
		const part = text.slice(start, end);
		if (!cjk.test(part) || !/[!-~]/.test(part)) return;
		const spaced = pangu.spaceText(part);
		if (spaced !== part) replace(start, end, spaced);
	}

	function data(start: number, end: number) {
		advance(start);
		while (literal && literal.index < end) {
			const at = literal.index;
			if (at > start) {
				prose(start, at);
				if (literal[0] !== "·" && cjk.test(text[at - 1])) replace(at, at, " ");
			}
			start = at + literal[0].length;
			if (start > end) return;
			literal = matches.next().value;
		}
		prose(start, end);
	}

	if (!markdown.test(text)) {
		data(0, text.length);
	} else {
		const chunks = preprocess()(text, undefined, true);
		const events = postprocess(parse({ extensions }).document().write(chunks));
		let skipUntil = 0;
		for (const [kind, token] of events) {
			const { type, start: { offset: start }, end: { offset: end } } = token;
			if ((kind === "enter" ? start : end) < skipUntil) continue;
			if (kind === "enter") {
				// A shortcut or collapsed reference uses its label as a lookup key.
				if (protectedTokens.has(type) ||
					((type === "link" || type === "image") && text[end - 1] === "]")) {
					skipUntil = end;
				} else if (type === "data") {
					data(start, end);
				} else if (type === "codeText") {
					if (start && cjk.test(text[start - 1])) insert(start);
					if (end < text.length && cjk.test(text[end])) insert(end);
				}
			}
			if (emphasis.has(type)) {
				// Use the outside edge of a nested delimiter run, e.g. ***API***.
				if (kind === "enter") {
					let inner = start;
					while (/[*_~]/.test(text[inner])) inner++;
					if (crosses(text[start - 1], text[inner])) insert(start);
				} else {
					let inner = end - 1;
					while (/[*_~]/.test(text[inner])) inner--;
					if (crosses(text[inner], text[end])) insert(end);
				}
			}
		}
	}
	return result + text.slice(cursor);
}

export function spaceText(text: string): string {
	if (!text || !cjk.test(text)) return text;
	// micromark strips a leading BOM before calculating offsets.
	const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
	const body = text.slice(bom.length);
	if (isJson(body)) return text;
	try {
		return bom + format(body);
	} catch {
		// Never block a pi turn on a parser or formatter error.
		return text;
	}
}
