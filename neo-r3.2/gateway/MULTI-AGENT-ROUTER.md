# Multi-agent and app catalog

Routa now has a configuration-only catalog for the next multi-agent layer in
`multi-agent-catalog.mjs`.

It has two jobs.

- Discover supported AI clients and app capabilities without returning
  credentials, cookies, account names or file content.
- Preflight a bounded handoff from one connected AI client to another and list
  the app scopes required by the task.

`planAgentHandoff` never executes a task. A ready plan still requires an
authenticated `neo_invoke` call and produces the normal Routa receipt. A blocked
plan identifies the missing client connection or app grant.

`multi-agent-dispatch.mjs` adds the host-side dispatch adapter. The host
registers an authenticated handler for each connected AI, grants an app scope,
and calls `dispatch`. The target receives only a bounded task envelope. The
adapter returns `dispatch_verified` or `dispatch_failed`, stores one receipt per
request ID, and replays the same receipt for duplicate requests.

The catalog includes Codex, ChatGPT, Claude, Cursor, Gemini, Windsurf, Grok,
Perplexity, DeepSeek, Qwen, Kimi, Mistral, Coze, OpenAI, Anthropic and Google
API agents. It also lists free or local options such as Ollama, Local Llama,
LM Studio, Jan, Gemma and Phi. `free_local` means the model runs on the user's own machine. `provider_free_tier` depends on the provider's current limits and is never treated as guaranteed free. App capabilities include files,
project files, WeChat, Douyin, X, Gmail, browser, Photos, Camera, Office,
GitHub, Notion, Telegram, Slack and Discord.

This is a routing and discovery layer. It does not claim that iOS permits
background control of every third-party app. Each platform and action still
requires a host adapter and explicit permission.

Run the isolated check with

```sh
npm run test:multi-agent
```
