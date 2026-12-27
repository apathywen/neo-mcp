# Routa MCP · Which quote did your AI read?

[中文说明](README.zh-CN.md)

Two sources hold different versions of `quote.txt`. Run a simulation or try two explicitly shared local folders. Routa gives an MCP client the source, date and a short-lived ID for each result. Compare both quotes without silently choosing the newest file.

## Product site source

The English Routa product landing page source is in [`site/`](site/). It is a static preview for the product domain and labels simulator, signing and cross-network limits conservatively.

## Routa R3.2 device gateway preview

The current developer preview is in [`neo-r3.2/`](neo-r3.2/). This public Core checkout includes the Mac Gateway source, protocol tests, archived simulator material, and acceptance records. The [iPhone Xcode project](neo-r3.2/iphone/) is included. The local M10 check verifies source availability only. A user-confirmed real-device result remains recorded separately and is not presented as a reproducible result of this archive.

Start with [`neo-r3.2/README.md`](neo-r3.2/README.md) and read the release checklist before connecting an AI client.

## Open-source core and paid services

This repository contains **Routa Core**, the open-source compatibility layer behind the Routa product and is licensed under the [Apache License 2.0](LICENSE). The free core covers the local MCP server, explicit resource selection, revocation, local device tools, and verifiable receipts. You may use, modify, and redistribute it under the license terms.

**Routa Cloud** is a separate hosted product. Cross-network relay, managed device enrollment, persistent queues, team permissions, usage quotas, hosted storage, support, and service-level commitments may require a paid plan. The license does not grant access to Routa Cloud accounts, production credentials, or hosted service commitments.

The Routa name, logos, domains, and hosted service are not licensed as trademarks by Apache-2.0. The root `package.json` remains `private` so this composite preview is not accidentally published to npm. GitHub distribution and the Apache-2.0 license are unaffected.

The official Routa Cloud deployment bundle and operator scripts are kept in the private repository `apathywen/neo-connect-ettune`. They are not included in this public Core repository. The public local connector and protocol code remain available for self-hosted development.

## Join the 20-person pilot

Routa is looking for developers who already use MCP with Muse, Codex, Claude, ChatGPT, or Cursor. The first task is a small, repeatable workflow with fictional files. [Join the pilot](https://github.com/apathywen/routa/issues/new?template=pilot.yml) and tell us which AI client and task you want to try.

See the [growth kit](growth/README.md) for the 30-second demo, five-minute quick start, privacy statement, and community post drafts. [Watch the demo video](growth/neo-demo-30s.mp4).

**Positioning**

Routa lets any AI client use approved Mac and iPhone files and apps through MCP, then returns a verifiable receipt.


## Try it locally

Use Node.js 22.14 or newer and npm. In the repository root run

```sh
npm ci --ignore-scripts
npm run pilot
npm run demo
npm test
```

For a repeatable first-run check, use `npm run pilot:check`. It runs the local
test suite, creates the fictional `.neo-trial` only when it does not exist,
checks the local configuration, and runs the revocation sample. A failed check
stops at the first failing command and preserves the existing trial directory.

The pilot creates two temporary folders on this computer, checks both quotes over MCP, revokes one folder, verifies the other still works and removes the fixtures. No account needed. Look for `PASS`.

Expected output for the separate in-memory demo

```text
Routa MCP | simulated devices | fictional quotes
studio quote.txt 2026-01-01 Sample quote, USD 86 per unit.
office quote.txt 2026-01-02 Sample quote, USD 91 per unit.
```

The newer quote costs USD 5 more per unit. The example client collects the sources. You or your assistant can compare them.

## Create a local trial for your AI client

After installing dependencies on macOS or Linux run `npm run setup`. It creates a private `.neo-trial` folder in this checkout, writes two fictional quotes and generates `.neo-trial/mcp.json`. It verifies both quotes with a local MCP client. No external AI settings are changed. `npm run pilot:check` performs the same first-run sequence without replacing an existing trial directory.

1. After PASS, merge the neo-trial entry into a client supporting local stdio and mcpServers. Keep existing entries. Do not share the generated paths.
2. Ask “Compare quote.txt from north and south. Which lead time fits five days?” Expect south, CNY 91, four days. This checks the stated lead time only.
3. Run `npm run doctor` to recheck the generated config and sample access. It does not check your AI account. Removing the north marker blocks subsequent reads and doctor should flag north. Remove its three arguments from the client before restarting. Repeating setup never restores a revoked grant.

Only put fictional files in these folders. Everything eligible becomes readable by the connected client. To stop, remove the neo-trial entry and stop the server. No public signup or hosted access is included.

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

## Try your own sample folders (macOS and Linux)

Only use isolated test folders that you control. In each folder create an empty regular file called `.neo-share`. Use absolute canonical paths without trailing slashes or symlinks. In the local MCP configuration above replace the args array with

```json
["/absolute/path/to/neo-mcp/server.mjs", "--folder", "north", "/absolute/path/to/north", "--folder", "south", "/absolute/path/to/south"]
```

Restart the client. Ask it to find files by name, read each version and cite the folder aliases. The device field here names a folder on this computer. No remote device is connected.

* Share 1–8 distinct folders. All eligible top-level files, including new files, become available to that client. Only UTF-8 TXT, MD and CSV up to 32 KiB can be read. Hidden files, symlinks, hard links and nested files are skipped. Scans stop at 500 entries or 20 matching files per folder. Check partial before drawing conclusions.
* Remove the marker to stop future reads. Remove the matching configuration arguments before restarting. Previously returned results may remain with the client. Restarting with an invalid folder configuration fails closed. Omitting all flags starts the in-memory sample.
* Keep folders private to your own OS account. This preview checks file metadata and marker identity, not a filesystem sandbox. Never share personal, credential or production folders. Never expose the server to the network.

## Boundaries

By default this alpha runs an MCP server over stdio with two in-memory fixtures. The demo needs no account, cloud relay, API key, device access or language model. Folder access requires explicit local configuration. Phone pairing and command execution are unavailable. The sample identity is fixed. Keep the server local. Your chosen AI client may send tool output to its provider.

[How to report a problem](SECURITY.md) · [中文快速开始](README.zh-CN.md)

Routa Core is provided under Apache-2.0. The hosted Routa Cloud service and commercial plans are separate from this repository.

## Help shape the first real-device pilot

[Share preview feedback](https://github.com/apathywen/routa/issues/new?template=preview.yml) after the demo. Tell us what you would want your own assistant to find and how often. Use fictional examples only. Issues are public when the repository is public. This is a free sample. Real-device enrollment and billing are separate and unavailable here.

## Routa / Routa Core compatibility

Routa is the product brand. The repository and MCP tool identifiers retain `neo_` names for compatibility with existing client configurations. New integrations should describe the product as Routa and may continue using the stable Routa Core protocol names.
