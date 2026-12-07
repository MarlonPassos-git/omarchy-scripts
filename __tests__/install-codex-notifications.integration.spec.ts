import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { parse } from "smol-toml";
import { ROOT, systemFixture } from "./system-fixture.ts";

test("installs the Codex observer while preserving other settings and remaining idempotent", (context) => {
  const fixture = systemFixture(context);
  const codexHome = join(fixture.directory, "codex");
  const config = join(codexHome, "config.toml");
  const hook = join(fixture.directory, ".config/omarchy/hooks/post-boot.d/omarchy-codex-notifications.sh");
  mkdirSync(codexHome, { recursive: true });
  mkdirSync(dirname(hook), { recursive: true });
  const original = 'model = "test-model"\n[tui]\nnotifications = [\n "agent-turn-complete",\n "approval-requested",\n]\nstatus_line = ["git-branch"]\n';
  writeFileSync(config, original);
  const oldHook = "#!/bin/sh\n# Managed by omarchy-scripts: Codex notifications.\necho previous\n";
  writeFileSync(hook, oldHook);
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = fixture.run("scripts/install-codex-notifications.ts", ["--no-start"], { CODEX_HOME: codexHome });
    assert.equal(result.status, 0, result.stderr);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(parse(readFileSync(config, "utf8")))), {
    model: "test-model", notify: [process.execPath, join(ROOT, "src/omarchy-codex-notify.ts")],
    tui: { notifications: false, status_line: ["git-branch"] },
  });
  const backups = readdirSync(codexHome).filter((name) => name.startsWith("config.toml.bak."));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(join(codexHome, backups[0]), "utf8"), original);
  assert.ok(statSync(hook).mode & 0o111);
  assert.equal(spawnSync("bash", ["-n", hook]).status, 0);
  assert.match(readFileSync(hook, "utf8"), /--start$/m);
  const backupDir = join(dirname(dirname(hook)), "backups");
  const hookBackups = readdirSync(backupDir);
  assert.equal(hookBackups.length, 1);
  assert.equal(readFileSync(join(backupDir, hookBackups[0]), "utf8"), oldHook);
});

test("refuses to overwrite a personal Codex notifier or a personal post-boot hook", (context) => {
  const fixture = systemFixture(context);
  const codexHome = join(fixture.directory, "codex");
  const config = join(codexHome, "config.toml");
  const hook = join(fixture.directory, ".config/omarchy/hooks/post-boot.d/omarchy-codex-notifications.sh");
  mkdirSync(codexHome, { recursive: true });
  writeFileSync(config, 'notify = ["another-program"]\n');
  const existingNotify = fixture.run("scripts/install-codex-notifications.ts", ["--no-start"], { CODEX_HOME: codexHome });
  assert.equal(existingNotify.status, 1);
  assert.match(existingNotify.stderr, /another integration/);
  assert.equal(existsSync(hook), false);
  writeFileSync(config, 'model = "test"\n');
  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\necho personal\n");
  const existingHook = fixture.run("scripts/install-codex-notifications.ts", ["--no-start"], { CODEX_HOME: codexHome });
  assert.equal(existingHook.status, 1);
  assert.match(existingHook.stderr, /another integration/);
  assert.equal(readFileSync(config, "utf8"), 'model = "test"\n');
  assert.equal(readFileSync(hook, "utf8"), "#!/bin/sh\necho personal\n");
});

test("inserts a root notification setting while preserving CRLF and an unterminated table header", (context) => {
  const fixture = systemFixture(context);
  const codexHome = join(fixture.directory, "codex");
  const config = join(codexHome, "config.toml");
  mkdirSync(codexHome, { recursive: true });
  writeFileSync(config, '# keep this comment\r\nmodel = "test"\r\n[tui] # keep this too');
  const result = fixture.run("scripts/install-codex-notifications.ts", ["--no-start"], { CODEX_HOME: codexHome });
  assert.equal(result.status, 0, result.stderr);
  const updated = readFileSync(config, "utf8");
  assert.ok(updated.includes('# keep this comment\r\nmodel = "test"\r\n[tui] # keep this too\n'));
  assert.deepEqual(parse(updated).notify, [process.execPath, join(ROOT, "src/omarchy-codex-notify.ts")]);
  assert.equal((parse(updated).tui as { notifications: boolean }).notifications, false);
});
