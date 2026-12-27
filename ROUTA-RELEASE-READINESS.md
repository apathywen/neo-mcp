# Routa release readiness

This checklist separates work verified in this repository from work needing an external account, device, or service.

## Verified in this repository

- Routa branding is used in the public site and documentation.
- The repository is published at `https://github.com/apathywen/routa`.
- GitHub Pages is configured to publish `docs/` with `routa.im` as the custom domain.
- The local Core uses fictional fixtures and keeps `neo_*` MCP tool names stable for compatibility.
- Root tests, AI-to-AI dispatch tests, Windows/Linux adapter tests, and connector protocol tests pass.
- `npm run check` verifies the local package, site, domain file, license, and Pages artifact.

## External acceptance still required

- Add the four GitHub Pages A records at the domain registrar and wait for DNS propagation.
- Confirm `https://routa.im` and enable HTTPS after the custom domain becomes valid.
- Sign and test the iPhone build on a real device.
- Test a Windows host and a Linux host with user-controlled fictional folders.
- Connect each supported AI client using the user's own account and confirm receipt states.
- Configure a payment provider, terms, privacy policy, support address, and data-retention policy before charging users.

## Release rule

Do not describe an external item as live until its URL, device receipt, or provider dashboard has been checked. A simulator, local test, or GitHub commit is evidence of source readiness only.
