import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { parse } from "smol-toml";
import { ROOT, systemFixture } from "./system-fixture.ts";

test("installs and uninstalls personal Lua bindings, Alacritty hints and the retired Code Hint symlink", (context) => {
  const fixture = systemFixture(context);
  const config = join(fixture.directory, ".config/alacritty/alacritty.toml");
  const bindings = join(fixture.directory, ".config/hypr/bindings.lua");
  const retired = join(fixture.directory, ".local/bin/omarchy-copy-code-hint");
  const hint = join(dirname(retired), "omarchy-open-terminal-hint");
  const fragment = join(dirname(config), "omarchy-scripts.toml");
  for (const file of [config, bindings, retired]) mkdirSync(dirname(file), { recursive: true });
  symlinkSync(join(ROOT, "src/omarchy-copy-code-hint.ts"), retired);
  fixture.fake("hyprctl", "process.exitCode = 0;");
  const original = 'general.import = ["~/theme.toml",]\n[font]\nsize = 12\n';
  writeFileSync(config, original);
  writeFileSync(bindings, "-- private binding\n \t\n\t \n");
  const installed = fixture.run("scripts/install.ts");
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(lstatSync(retired, { throwIfNoEntry: false }), undefined);
  assert.equal(readlinkSync(hint), join(ROOT, "src/omarchy-open-terminal-hint.ts"));
  assert.equal(readlinkSync(fragment), join(ROOT, "config/alacritty/omarchy-scripts.toml"));
  const generated = readFileSync(bindings, "utf8");
  assert.ok(generated.startsWith("-- private binding\n\n-- BEGIN omarchy-scripts\n"));
  assert.match(generated, /hl\.unbind\("SUPER \+ SHIFT \+ PRINT"\)/);
  assert.match(generated, /o\.bind\("SUPER \+ SHIFT \+ PRINT", "Active window screenshot", ".*omarchy-capture-active-window\.ts"\)/);
  assert.match(generated, /omarchy-layout-main-two-stack\.ts/);
  assert.match(generated, /omarchy-grammar\.ts/);
  assert.deepEqual(JSON.parse(JSON.stringify(parse(readFileSync(config, "utf8")))), {
    general: { import: ["~/theme.toml", "~/.config/alacritty/omarchy-scripts.toml"] }, font: { size: 12 },
  });
  const backup = readdirSync(dirname(config)).find((name) => name.startsWith("alacritty.toml.bak."));
  assert.ok(backup);
  assert.equal(readFileSync(join(dirname(config), backup), "utf8"), original);
  assert.equal(fixture.run("scripts/install.ts").status, 0);
  assert.equal(readFileSync(bindings, "utf8"), generated);
  assert.equal(readdirSync(dirname(config)).filter((name) => name.includes(".bak.")).length, 1);

  const personalCommand = join(fixture.directory, "personal-hint");
  writeFileSync(personalCommand, "");
  symlinkSync(personalCommand, retired);
  assert.equal(fixture.run("scripts/uninstall.ts").status, 0);
  assert.equal(readFileSync(bindings, "utf8"), "-- private binding\n");
  assert.equal(existsSync(hint), false);
  assert.equal(existsSync(fragment), false);
  assert.equal(readlinkSync(retired), personalCommand);
  assert.equal(fixture.run("scripts/uninstall.ts").status, 0);
});

test("rejects a missing or unsupported Alacritty config before installing links", (context) => {
  const fixture = systemFixture(context);
  const config = join(fixture.directory, ".config/alacritty/alacritty.toml");
  const missing = fixture.run("scripts/install.ts");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Alacritty config missing/);
  mkdirSync(dirname(config), { recursive: true });
  writeFileSync(config, '[font]\nsize = 12\n');
  const unsupported = fixture.run("scripts/install.ts");
  assert.equal(unsupported.status, 1);
  assert.match(unsupported.stderr, /expected a one-line array/);
  assert.equal(existsSync(join(fixture.directory, ".local/bin")), false);
});

test("only the native terminal link hint remains configured in Alacritty", () => {
  const config = parse(readFileSync(join(ROOT, "config/alacritty/omarchy-scripts.toml"), "utf8"));
  const hints = config.hints as { enabled: { regex: string; binding: { key: string }; mouse: { enabled: boolean }; command: string }[] };
  assert.equal(hints.enabled.length, 1);
  assert.equal(hints.enabled[0].command, "omarchy-open-terminal-hint");
  assert.equal(hints.enabled[0].binding.key, "O");
  assert.equal(hints.enabled[0].mouse.enabled, true);
  // Rust regex flags are scoped in the Alacritty configuration; JavaScript takes a single flags argument.
  const matcher = new RegExp(hints.enabled[0].regex.replace("(?i:chrome://)", "(?:chrome://)")
    .replaceAll("(?m:", "(?:").replaceAll("(?i:", "(?:"), "im");
  for (const target of ["chrome://inspect/#remote-debugging", "https://example.com/docs/", "~/Pictures/", "~/Videos/example.WEBM", "/tmp/Documents/report.pdf"]) {
    assert.equal(matcher.exec(`Open \`${target}\` now`)?.[0].trim().replace(/^`|`$/g, ""), target);
  }
  assert.equal(matcher.test("~/Downloads/example.docx.exe"), false);
});
