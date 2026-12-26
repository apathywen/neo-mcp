# Neo R3.2

Neo is a device gateway for AI clients. This public Core checkout contains the Mac Gateway source, MCP protocol tests, and a local candidate bundle. The iPhone Xcode project is maintained separately from this checkout.

## License and service boundary

The Neo Core source in this repository is licensed under the [Apache License 2.0](../LICENSE). Neo Cloud relay, managed enrollment, production credentials, quotas, team controls, and support are separate services. The license does not grant access to hosted accounts or service commitments. The Neo name and logos remain product identifiers.

The official hosted deployment bundle and operator scripts are maintained privately in `apathywen/neo-connect-ettune`. This public preview contains the local connector and protocol implementation for self-hosted development.

## Included

- `gateway/` Mac Gateway and MCP sources
- `M10-PLATFORM-REPORT.md` current Windows, Linux, iPhone and cross-network status boundaries
- `release/` test bundle, simulator app, compatibility report, checksum list, and acceptance record

## Verification

Run `npm run test:n13` for the current archived-package evidence. The historical acceptance record retains the user's on-device confirmation, while `npm run report:m10` reports whether this checkout can independently reproduce each platform. In the current checkout, the iPhone source is absent and cross-network receipts are not run, so `readyForM10` is false.

Run the source-only checks from `gateway/` with Node.js 22.14 or newer using `npm run test:phone-controls` and `npm run test:protocol`. The cross-platform protocol smoke test is `npm run test:platform-agents`, covering the Windows and Linux adapters with injected, non-shell host adapters. The full `npm run test:gateway` integration check requires the separately installed Neo Mac app executable and local macOS permissions. Use fictional data only. Do not put passwords, access tokens, personal folders, or production files in a shared directory.

Any iPhone simulator archive or real-device build requires the separately maintained native source, Xcode signing, and the developer's own Apple account.

## Scope

This is a developer preview. It does not claim formal support for every application or operating system. App actions remain subject to macOS, iOS, and application permissions. Read the release checklist before connecting an AI client.

## Join the 20-person pilot

Neo is looking for developers who already use MCP with Muse, Codex, Claude, ChatGPT, or Cursor. [Join the pilot](https://github.com/apathywen/neo-mcp/issues/new?template=pilot.yml) with a fictional first task.

**Positioning**

Neo lets any AI client use approved Mac and iPhone files and apps through MCP, then returns a verifiable receipt.

Use the [five-minute quick start](QUICKSTART-5-MIN.md) and the [growth kit](../growth/README.md) when preparing a pilot.
