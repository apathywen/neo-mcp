# Multi-agent and app catalog

Neo now has a configuration-only catalog for the next multi-agent layer in
`multi-agent-catalog.mjs`.

It has two jobs.

- Discover supported AI clients and app capabilities without returning
  credentials, cookies, account names or file content.
- Preflight a bounded handoff from one connected AI client to another and list
  the app scopes required by the task.

`planAgentHandoff` never executes a task. A ready plan still requires an
authenticated `neo_invoke` call and produces the normal Neo receipt. A blocked
plan identifies the missing client connection or app grant.

The first catalog includes Codex, ChatGPT, Claude, Cursor, Gemini, Windsurf,
OpenAI, Anthropic and Google API agents. App capabilities include files,
project files, WeChat, Douyin, X, Gmail, browser, Photos, Camera, Office,
GitHub, Notion, Telegram, Slack and Discord.

This is a routing and discovery layer. It does not claim that iOS permits
background control of every third-party app. Each platform and action still
requires a host adapter and explicit permission.

Run the isolated check with

```sh
npm run test:multi-agent
```
