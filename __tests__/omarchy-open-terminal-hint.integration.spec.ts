import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../src/omarchy-open-terminal-hint.ts", import.meta.url));
const CHROME_URL = "chrome://inspect/#remote-debugging";

function desktopFixture(context: TestContext, mode: "closed" | "focus-lost") {
  const directory = mkdtempSync(join(tmpdir(), "chrome-terminal-hint-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const calls = join(directory, "calls.jsonl");
  const opened = join(directory, "opened");
  const env = { ...process.env, PATH: directory, TEST_CALLS: calls, TEST_OPENED: opened, TEST_MODE: mode };
  const fake = `#!${process.execPath}
const fs = require("node:fs");
const path = require("node:path");
const command = path.basename(process.argv[1]);
const args = process.argv.slice(2);
fs.appendFileSync(process.env.TEST_CALLS, JSON.stringify([command, ...args]) + "\\n");
const window = { address: "0x42", class: "google-chrome", mapped: true, hidden: false, focusHistoryID: 1 };
if (command === "google-chrome-stable") fs.writeFileSync(process.env.TEST_OPENED, "");
if (command === "hyprctl" && args[0] === "clients") {
  const opened = process.env.TEST_MODE !== "closed" || fs.existsSync(process.env.TEST_OPENED);
  console.log(JSON.stringify(opened ? [window] : []));
}
if (command === "hyprctl" && args[0] === "activewindow") {
  console.log(JSON.stringify(process.env.TEST_MODE === "focus-lost" ? {} : window));
}
`;
  for (const command of ["google-chrome-stable", "hyprctl", "wtype"]) {
    writeFileSync(join(directory, command), fake, { mode: 0o755 });
  }
  return {
    run: () => spawnSync(process.execPath, [SCRIPT, CHROME_URL], { env, encoding: "utf8", timeout: 8_000 }),
    calls: (): string[][] => existsSync(calls)
      ? readFileSync(calls, "utf8").trim().split("\n").map((line) => JSON.parse(line))
      : [],
  };
}

test("opens Chrome when needed and passes the complete internal URL to the address bar", (context) => {
  const fixture = desktopFixture(context, "closed");
  const result = fixture.run();
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fixture.calls().some(([command, option]) => command === "google-chrome-stable" && option === "--new-window"));
  const typing = fixture.calls().filter(([command]) => command === "wtype");
  assert.ok(typing.some((call) => call.includes("t")), "opens a tab");
  const fragments = typing.filter((call) => call.includes("--")).map((call) => call.at(-1));
  assert.equal(fragments.join(""), CHROME_URL);
  assert.equal(typing.at(-1)?.at(-1), "Return");
});

test("Chrome hints stop without typing when the selected window loses focus", (context) => {
  const fixture = desktopFixture(context, "focus-lost");
  const result = fixture.run();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Google Chrome perdeu o foco/);
  assert.ok(fixture.calls().every(([command]) => command !== "wtype"));
});
