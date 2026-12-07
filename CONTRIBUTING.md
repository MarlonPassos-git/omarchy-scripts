# Contributing

Use Node.js 26 LTS and npm. Desktop changes target Omarchy 4.6 and the
Hyprland Lua APIs.

## Development

From the checkout, verify that your shell uses Node 26, install the
dependencies and run the same checks as CI.

```bash
node --version
npm ci
npm run lint
npm run typecheck
npm run test:coverage
```

Run a focused suite with Node's test runner.

```bash
node --test __tests__/omarchy-open-terminal-hint.integration.spec.ts
```

Executable TypeScript runs directly in Node. Register new commands in
[src/manifest.tsv](src/manifest.tsv) and document their dependencies and
shortcuts in the [README](README.md). Keep user-facing changes in the dated
[Changelog](CHANGELOG.md).

## Desktop verification

Test installer changes with temporary configuration paths. The installer
integration tests exercise both installation and removal with isolated
configuration directories. Use real Omarchy 4.6 for the final check of
Hyprland dispatchers, Alacritty hints and native notifications.

Use Codex notification previews with example content. Provide a loopback
OpenAI-compatible endpoint for Grammar recordings and run graphical demos in
an isolated session. Review the recording before adding its preview to the
README.
