# Routa R3.2

Routa is a device gateway for AI clients. This public Core checkout contains the Mac Gateway source, MCP protocol tests, and a local candidate bundle. The [iPhone Xcode project](iphone/) is included.

## License and service boundary

The Routa Core source in this repository is licensed under the [Apache License 2.0](../LICENSE). Routa Cloud relay, managed enrollment, production credentials, quotas, team controls, and support are separate services. The license does not grant access to hosted accounts or service commitments. The Routa name and logos remain product identifiers.

The official hosted deployment bundle and operator scripts are maintained privately in `apathywen/neo-connect-ettune`. This public preview contains the local connector and protocol implementation for self-hosted development.

## Included

- `gateway/` Mac Gateway and MCP sources
- `gateway/M10-PLATFORM-REPORT.md` current Windows, Linux, iPhone and cross-network status boundaries
- `release/` test bundle, simulator app, compatibility report, checksum list, and acceptance record

## Verification

From `gateway/`, run `npm run test:n13` to check the archived gateway and native sources. On macOS this includes Swift command and loopback receipt tests. Run `npm run report:m10` for local platform checks. The user's earlier on-device confirmation is recorded separately. Live cross-network receipts and device signing are outside this report, so `readyForM10` remains false.

Run the source-only checks from `gateway/` with Node.js 22.14 or newer using `npm run test:phone-controls` and `npm run test:protocol`. The cross-platform protocol smoke test is `npm run test:platform-agents`, covering the Windows and Linux adapters with injected, non-shell host adapters. The full `npm run test:gateway` integration check requires the separately installed Routa Mac app executable and local macOS permissions. Use fictional data only. Do not put passwords, access tokens, personal folders, or production files in a shared directory.

Run `./iphone/build-simulator.command` from this directory with Xcode and the iOS Simulator SDK for an unsigned simulator build. Installation on a physical iPhone requires device signing.

## Scope

This is a developer preview. It does not claim formal support for every application or operating system. App actions remain subject to macOS, iOS, and application permissions. Read the release checklist before connecting an AI client.

## Join the 20-person pilot

Routa is looking for developers who already use MCP with Muse, Codex, Claude, ChatGPT, or Cursor. [Join the pilot](https://github.com/apathywen/routa/issues/new?template=pilot.yml) with a fictional first task.

**Positioning**

Routa lets any AI client use approved Mac and iPhone files and apps through MCP, then returns a verifiable receipt.

Use the [five-minute quick start](QUICKSTART-5-MIN.md) and the [growth kit](../growth/README.md) when preparing a pilot.
