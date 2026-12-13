# pi-pangu-spacing

Pi extension for spacing mixed CJK and Latin text with [pangu.js](https://github.com/vinta/pangu.js).

```text
你好world                 → 你好 world
第2步：打开src/index.ts    → 第 2 步：打开 src/index.ts
中文**API**接口            → 中文 **API** 接口
```

## Install from a local checkout

Run `npm install` in the repository. To keep the checkout outside Pi's extensions
directory, link it once from `~/.pi/agent/extensions/pi-pangu-spacing`. Skip this step
if the link already exists.

On Windows, run these PowerShell commands from the repository root.

```powershell
$extensions = Join-Path $HOME ".pi/agent/extensions"
New-Item -ItemType Directory -Path $extensions -Force | Out-Null
New-Item -ItemType Junction -Path (Join-Path $extensions "pi-pangu-spacing") -Target (Get-Location).Path
```

On macOS or Linux, run these commands from the repository root.

```sh
mkdir -p ~/.pi/agent/extensions
ln -s "$PWD" ~/.pi/agent/extensions/pi-pangu-spacing
```

Run `/reload` in Pi after installation or source changes. Local settings in
`config.json` are ignored by Git.

## Usage

In Pi's terminal editor, type `/pangu` to see the master toggle and all six
subcommands. Use ↑/↓ to choose, Tab to fill in the command, or Enter to run the
highlighted command. The first item still toggles spacing. After `/pangu `, Tab
reopens the argument list. Filter by English prefix (`ou`) or Chinese keyword
(`回复`). In the argument list, Enter fills the selection. Press Enter again to run it.

| Command | Effect |
| --- | --- |
| `/pangu` | Toggle the master switch without changing the other settings |
| `/pangu on`, `/pangu off` | Set the master switch |
| `/pangu status` | Show the four settings without writing the file |
| `/pangu input` | Toggle spacing before user input reaches the model |
| `/pangu output` | Toggle spacing on finalized assistant text |
| `/pangu rpc` | Allow or bypass spacing in RPC mode. The input and output switches still apply |

The extension saves changes in `config.json`. Missing keys use these defaults, including
when upgrading from a file containing only `enabled`.

```json
{
  "enabled": true,
  "input": false,
  "output": true,
  "rpc": false
}
```

If saving fails, Pi shows a warning and keeps the new setting in memory.

## What changes

By default, Pi receives your original prompt. When input spacing is enabled, the
`input` hook still skips commands starting with `/` or `!` and extension-injected messages.

Output spacing runs once per finalized assistant message via `message_end`.
The formatted text enters session history and subsequent model context. Streaming
updates, thinking blocks, tool calls and tool results are left alone.

[Micromark](https://github.com/micromark/micromark) identifies Markdown source
ranges. The extension formats prose and adds spacing outside emphasis markers.
It preserves inline code, fenced and indented code blocks, Markdown link destinations,
reference definitions and standalone JSON values. A text block is parsed independently.

Bare URLs and paths are detected heuristically. Use backticks for exact identifiers,
ambiguous paths, or commands. Fence JSON and code embedded in prose, especially
when they span multiple lines. A line indented inside a continuing Markdown paragraph
can still be prose.

## Tests

Run `npm test` with Node.js 22.18+ or 24+ from this directory. Tests check expected
output, repeat formatting, message handling and command behavior. Settings are
stored in memory during tests, leaving the installed configuration untouched.
