#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { parse } from "smol-toml";
import { ROOT, backupPath, replaceFile, replaceWithBackup } from "./lib/install-config.ts";

const HOOK_MARKER = "# Managed by omarchy-scripts: Codex notifications.";
const HANDLER = join(ROOT, "src/omarchy-codex-notify.ts");

function updateTomlValue(lines: string[], index: number, key: string, value: string): string {
  // The old Codex setting can be a multiline TOML array.
  for (let end = index + 1; end <= lines.length; end++) {
    try { parse(lines.slice(index, end).join("")); } catch { continue; }
    lines.splice(index, end - index, `${key} = ${value}\n`);
    return lines.join("");
  }
  throw new Error(`${key}: expected a valid TOML value.`);
}

function replaceSetting(text: string, section: string, key: string, value: string): string {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let current: string | undefined = "";
  let sectionStart = section ? undefined : 0;
  for (const [index, line] of lines.entries()) {
    const header = /^\s*\[([^\[\]]+)\]\s*(?:#.*)?$/.exec(line);
    if (header) {
      current = header[1].trim();
      if (current === section) sectionStart = index + 1;
    } else if (line.trimStart().startsWith("[[")) current = undefined;
    if (current === section && new RegExp(`^\\s*${key}\\s*=`).test(line)) {
      return updateTomlValue(lines, index, key, value);
    }
  }
  if (sectionStart === undefined) return `${text.trimEnd()}\n\n[${section}]\n${key} = ${value}\n`;
  if (sectionStart > 0 && !lines[sectionStart - 1].endsWith("\n")) lines[sectionStart - 1] += "\n";
  lines.splice(sectionStart, 0, `${key} = ${value}\n`);
  return lines.join("");
}

function prepareConfig(original: string, command: string[]): string {
  const settings = parse(original);
  const current = settings.notify;
  const managed = Array.isArray(current) && current.length === 2 && typeof current[0] === "string" &&
    basename(current[0]) === "node" && current[1] === HANDLER;
  if (current !== undefined && !managed) {
    throw new Error("notify: another integration is configured; preserve or migrate it before installing.");
  }
  const updated = replaceSetting(replaceSetting(original, "", "notify", JSON.stringify(command)), "tui", "notifications", "false");
  const parsed = parse(updated);
  if (JSON.stringify(parsed.notify) !== JSON.stringify(command) || typeof parsed.tui !== "object" ||
      parsed.tui === null || !("notifications" in parsed.tui) || parsed.tui.notifications !== false) {
    throw new Error("config.toml: unsupported key layout; configuration was not changed.");
  }
  return updated;
}

function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

function writeHook(path: string, original: string | undefined, content: string): void {
  if (original === content) return;
  if (original !== undefined) {
    const backupDirectory = join(dirname(dirname(path)), "backups");
    mkdirSync(backupDirectory, { recursive: true });
    copyFileSync(path, backupPath(join(backupDirectory, "omarchy-codex-notifications.sh")));
  }
  replaceFile(path, content, 0o755);
}

function main(args: string[]): void {
  if (args.length && (args.length !== 1 || args[0] !== "--no-start")) {
    throw new Error("Usage: install-codex-notifications.ts [--no-start]");
  }
  const home = homedir();
  const codexHome = process.env.CODEX_HOME || join(home, ".codex");
  const config = join(codexHome, "config.toml");
  const original = existsSync(config) ? readFileSync(config, "utf8") : "";
  const updated = prepareConfig(original, [process.execPath, HANDLER]);
  const hook = join(process.env.XDG_CONFIG_HOME || join(home, ".config"), "omarchy/hooks/post-boot.d/omarchy-codex-notifications.sh");
  const originalHook = existsSync(hook) ? readFileSync(hook, "utf8") : undefined;
  if (originalHook !== undefined && !originalHook.includes(HOOK_MARKER)) {
    throw new Error("post-boot hook: another integration owns this path; configuration was not changed.");
  }
  // Omarchy 4.6 invokes post-boot hooks with Bash regardless of the filename.
  const content = [
    "#!/usr/bin/env bash", "set -euo pipefail", HOOK_MARKER,
    `export CODEX_HOME=${shellQuote(codexHome)}`,
    `exec ${shellQuote(process.execPath)} ${shellQuote(HANDLER)} --start`, "",
  ].join("\n");
  replaceWithBackup(config, original, updated);
  writeHook(hook, originalHook, content);
  console.log("Codex notifications configured.");
  if (args[0] === "--no-start") console.log("Observer startup skipped.");
  else {
    const observer = spawnSync(process.execPath, [HANDLER, "--start"], { stdio: "inherit" });
    if (observer.status !== 0) throw new Error("Could not start the observer.");
    console.log("Observer started; it will also start at login.");
  }
  console.log("Restart Codex sessions to load terminal notification settings.");
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
