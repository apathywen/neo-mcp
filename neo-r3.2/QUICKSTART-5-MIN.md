# Neo five-minute developer quick start

This path tests the public developer preview with fictional data. It does not grant access to your personal files or accounts.

## 1. Clone and install

```sh
git clone https://github.com/apathywen/neo-mcp.git
cd neo-mcp
npm ci --ignore-scripts
```

## 2. Run the original local MCP sample

```sh
npm run setup
npm run doctor
npm run pilot
npm test
```

Look for `PASS`. The sample creates temporary fictional quote files and removes them after the pilot.

## 3. Run the R3.2 protocol checks

```sh
cd neo-r3.2/gateway
npm ci --ignore-scripts
npm run test:phone-controls
npm run test:protocol
npm run test:platform-agents
```

These checks use local fixtures. The platform-agent command covers the Windows and Linux adapters without shell access. The full Gateway integration test additionally needs the Neo Mac app executable and macOS permissions.

## 4. Try one AI task

Use a local MCP client with the generated sample configuration. Ask the AI to compare the two fictional quote files and cite each source, version, and lead time.

## 5. Apply for the pilot

Open the [20-person pilot form](https://github.com/apathywen/neo-mcp/issues/new?template=pilot.yml). Use a fictional task description and never paste credentials or private file contents.
