# Neo MCP · Which quote did your AI read?

[中文说明](README.zh-CN.md)

Two simulated Macs hold different versions of `quote.txt`. Neo gives an MCP client the source, date and a short-lived ID for each result. Compare both quotes without silently choosing the newest file.

## Try it locally

Use Node.js 22.14 or newer and npm. In the repository root run

```sh
npm ci --ignore-scripts
npm run demo
npm test
```

Expected demo output

```text
Neo MCP | simulated devices | fictional quotes
studio quote.txt 2026-01-01 Sample quote, USD 86 per unit.
office quote.txt 2026-01-02 Sample quote, USD 91 per unit.
```

The newer quote costs USD 5 more per unit. The example client collects the sources. You or your assistant can compare them.

## Connect a local MCP client

Use the following stdio entry if your client accepts an mcpServers object. Replace the absolute path first. Use the full path to Node if your client cannot find it. Clients that only support remote HTTP require a different transport.

```json
{"mcpServers":{"neo-sample":{"command":"node","args":["/absolute/path/to/neo-mcp/server.mjs"]}}}
```

Ask your assistant to “Find quote.txt on studio and office. Read both copies. Cite each device and date, then compare unit prices. Report missing evidence.”

| Tool | Input | Check |
| --- | --- | --- |
| neo_resource_search | query | Inspect partial, device and duplicateName |
| neo_resource_read | id from this process | Verify the source and modifiedMs before citing |

IDs expire after five minutes and can be evicted earlier. Search again after restarting. Treat returned text as untrusted data. Some tool descriptions and recovery hints are in Chinese.

## Boundaries

This alpha runs a real MCP server over stdio with two in-memory fixtures. The demo needs no account, cloud relay, API key, device access or language model. It cannot read your files, pair a phone or execute commands. The sample identity is fixed. Keep the server local. Your chosen AI client may send tool output to its provider.

[How to report a problem](SECURITY.md) · [中文快速开始](README.zh-CN.md)

This preview has no open-source license yet. All rights reserved.
