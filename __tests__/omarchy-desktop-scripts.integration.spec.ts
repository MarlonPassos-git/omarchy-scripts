import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { systemFixture } from "./system-fixture.ts";

test("captures the focused window and includes the saved image in the notification", (context) => {
  const fixture = systemFixture(context);
  const clipboard = join(fixture.directory, "clipboard");
  const notification = join(fixture.directory, "notification");
  mkdirSync(join(fixture.directory, ".config"));
  writeFileSync(join(fixture.directory, ".config/user-dirs.dirs"), 'XDG_PICTURES_DIR="$HOME/Personal Pictures"\n');
  fixture.fake("hyprctl", 'console.log(JSON.stringify({at:[11,22],size:[333,444]}))');
  fixture.fake("grim", 'const [flag, geometry, target] = process.argv.slice(2); if (flag !== "-g" || geometry !== "11,22 333x444") process.exit(2); require("node:fs").writeFileSync(target, "png-bytes");');
  fixture.fake("wl-copy", 'require("node:fs").writeFileSync(process.env.TEST_CLIPBOARD, require("node:fs").readFileSync(0));');
  fixture.fake("omarchy", 'require("node:fs").writeFileSync(process.env.TEST_NOTIFICATION, JSON.stringify(process.argv.slice(2)));');
  const result = fixture.run("src/omarchy-capture-active-window.ts", [], { TEST_CLIPBOARD: clipboard, TEST_NOTIFICATION: notification });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(clipboard, "utf8"), "png-bytes");
  const target = join(fixture.directory, "Personal Pictures");
  const [file] = readdirSync(target);
  assert.match(file, /^screenshot.*\.png$/);
  assert.deepEqual(JSON.parse(readFileSync(notification, "utf8")), [
    "notification", "send", "Active window screenshot saved", `~/Personal Pictures/${file}`, "-t", "3000", "--image", join(target, file),
  ]);
});

test("rejects invalid focused-window geometry before capturing anything", (context) => {
  const fixture = systemFixture(context);
  fixture.fake("hyprctl", 'console.log(JSON.stringify({at:[0,0],size:[0,400]}))');
  const result = fixture.run("src/omarchy-capture-active-window.ts");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /activewindow must include/);
  assert.equal(existsSync(join(fixture.directory, "Pictures")), false);
});

test("resolves Hyprland through a trusted symlink and skips unsafe PATH entries", (context) => {
  const fixture = systemFixture(context);
  const bin = join(fixture.directory, "bin");
  const shared = join(fixture.directory, "shared");
  const writable = join(fixture.directory, "writable");
  const commands = join(fixture.directory, "commands");
  mkdirSync(shared);
  chmodSync(shared, 0o777);
  mkdirSync(writable);
  mkdirSync(commands);
  const marker = join(fixture.directory, "unexpected-command");
  const mock = "#!/bin/sh\nprintf unexpected > \"$UNEXPECTED_COMMAND\"\n";
  writeFileSync(join(shared, "hyprctl"), mock, { mode: 0o755 });
  writeFileSync(join(writable, "hyprctl"), mock, { mode: 0o755 });
  chmodSync(join(writable, "hyprctl"), 0o777);
  fixture.fake("hyprctl", 'console.log(JSON.stringify({at:[0,0],size:[0,400]}))');
  symlinkSync(join(bin, "hyprctl"), join(commands, "hyprctl"));
  const result = fixture.run("src/omarchy-capture-active-window.ts", [], {
    PATH: `./bin::${shared}:${writable}:${commands}`,
    UNEXPECTED_COMMAND: marker,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /activewindow must include/);
  assert.equal(existsSync(marker), false);
});

test("toggles only the current workspace using the Hyprland Lua API", (context) => {
  const fixture = systemFixture(context);
  const calls = join(fixture.directory, "hyprland");
  fixture.fake("hyprctl", `
  const args = process.argv.slice(2);
  require("node:fs").appendFileSync(process.env.TEST_CALLS, JSON.stringify(args) + "\\n");
  const id = process.env.TEST_WORKSPACE_ID;
  if (args[0] === "activeworkspace") console.log(JSON.stringify({ id:id ? Number(id) : undefined, name:id || "Demo", type:"normal", tiledLayout:process.env.TEST_LAYOUT }));
  if (args[0] === "activewindow") console.log(JSON.stringify({ address:"0x21" }));
  if (args[0] === "clients") console.log(JSON.stringify([
    { workspace:{name:"Demo"}, mapped:true, address:"0x21" }, { workspace:{name:"Demo"}, mapped:true, address:"0x22" },
    { workspace:{name:"Other"}, mapped:true, address:"0x23" }
  ]));
  `);
  fixture.fake("notify-send", "");
  const run = (layout: string) => fixture.run("src/omarchy-layout-main-two-stack.ts", [], { TEST_CALLS: calls, TEST_LAYOUT: layout });
  let result = run("dwindle");
  assert.equal(result.status, 0, result.stderr);
  let log = readFileSync(calls, "utf8");
  assert.ok(log.includes(JSON.stringify(["eval", 'hl.workspace_rule({ workspace = "name:Demo", layout = "master" })'])));
  assert.ok(log.includes("mfact exact 0.76"));
  assert.ok(log.includes("swapwithmaster"));
  assert.ok(log.includes("address:0x22"));
  assert.ok(!log.includes("address:0x23"));
  writeFileSync(calls, "");
  result = run("master");
  assert.equal(result.status, 0, result.stderr);
  log = readFileSync(calls, "utf8");
  assert.deepEqual(log.trim().split("\n").map((line) => JSON.parse(line)), [
    ["activeworkspace", "-j"], ["eval", 'hl.workspace_rule({ workspace = "name:Demo", layout = "dwindle" })'],
  ]);
  writeFileSync(calls, "");
  result = fixture.run("src/omarchy-layout-main-two-stack.ts", [], { TEST_CALLS: calls, TEST_LAYOUT: "master", TEST_WORKSPACE_ID: "6" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(readFileSync(calls, "utf8").includes(JSON.stringify(["eval", 'hl.workspace_rule({ workspace = "6", layout = "dwindle" })'])));
});
