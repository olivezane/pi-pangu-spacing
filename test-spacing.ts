import assert from "node:assert/strict";
import { test } from "node:test";
import { spaceText } from "./spacing.ts";

const cases: [string, string][] = [
	["打开src/index.ts", "打开 src/index.ts"],
	["版本2，示例：{\"字段A\":\"中文API\"}", "版本 2，示例：{\"字段A\":\"中文API\"}"],
	["\uFEFF{\"字段A\":\"中文API\"}", "\uFEFF{\"字段A\":\"中文API\"}"],
	["你好world", "你好 world"],
	["第2步：打开src/index.ts", "第 2 步：打开 src/index.ts"],
	["加粗**中文bold**测试", "加粗**中文 bold** 测试"],
	["**中文bold**开头", "**中文 bold** 开头"],
	["前缀**注意**后", "前缀**注意**后"],
	["删除~~中文del~~完", "删除~~中文 del~~ 完"],
	["这是`const 中文 = 1`代码", "这是 `const 中文 = 1` 代码"],
	["# 标题title", "# 标题 title"],
	["| 列A | x值 |", "| 列 A | x 值 |"],
	["中文**API**接口", "中文 **API** 接口"],
	["中文**API**接口，版本2", "中文 **API** 接口，版本 2"],
	["用~~API~~调用", "用 ~~API~~ 调用"],
	["中文***API***接口", "中文 ***API*** 接口"],
	["* 第一项\n\n中文*API*接口，版本2", "* 第一项\n\n中文 *API* 接口，版本 2"],
	["中文\\*API\\*接口，版本2", "中文\\*API\\*接口，版本 2"],
	["请保持`中*API*文`不动", "请保持 `中*API*文` 不动"],
	["使用``中`API文``测试", "使用 ``中`API文`` 测试"],
	["[说明API](./中文API.md)", "[说明 API](./中文API.md)"],
	["打开 C:\\项目\\中文API.ts，版本2", "打开 C:\\项目\\中文API.ts，版本 2"],
	["检查 ./src/中文API.ts 和 /tmp/中文API，版本2", "检查 ./src/中文API.ts 和 /tmp/中文API，版本 2"],
	["请看https://example.com/中文**API**，版本2", "请看 https://example.com/中文**API**，版本 2"],
	["中文A\uE0000\uE001", "中文 A\uE0000\uE001"],
	["阿·张使用API", "阿·张使用 API"],
	["请看 文件夹A/测试B.ts，版本2", "请看 文件夹A/测试B.ts，版本 2"],
	['打开 "C:\\资料A 版本2\\路径B.txt" 测试API', '打开 "C:\\资料A 版本2\\路径B.txt" 测试 API'],
	["[说明](https://example.com)中文API", "[说明](https://example.com)中文 API"],
	["\uFEFF`中文API`中文A", "\uFEFF`中文API` 中文 A"],
	["中**API [文档](./中文API.md) SDK**文", "中 **API [文档](./中文API.md) SDK** 文"],
	["中文A\r\n中文B", "中文 A\r\n中文 B"],
];

for (const code of [
	"```bash\nnpm install中文\n```",
	"```ts\nconst x = `中文API`;\n```",
	"```ts\nconst x = '中文**API**接口';\n```",
	"~~~ts\nconst x = '中文API';\n~~~",
	"    const x = '中文API';",
	"\tconst x = '中文API';",
	"> ```js\n> 中文API\n> ```",
]) {
	cases.push(["安装：\n\n" + code + "\n\n运行npm", "安装：\n\n" + code + "\n\n运行 npm"]);
}

for (const literal of [
	"", "已有空格的 text", "中文中文中文", "plain **text**",
	'{"字段A":"中文API"}', '  [ "中文API", {"版本2": 2} ]\n', '"中文API"',
	"![图片](../中文API.png)", "[中文API][]\n\n[中文API]: /中文API",
	"src/中文API.ts", "../项目A/文件B", "~/项目A/文件B", "\\\\server\\项目A\\文件B",
	"https://example.com/路径A?q=中文API", "<https://example.com/中文API>",
	"```ts\nconst x = '中文API';",
]) cases.push([literal, literal]);

for (const [input, expected] of cases) {
	test(JSON.stringify(input), () => {
		const once = spaceText(input);
		assert.equal(once, expected);
		assert.equal(spaceText(once), once, "spacing twice must keep the same text");
	});
}
