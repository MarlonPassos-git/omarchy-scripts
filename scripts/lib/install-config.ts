import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { findCommand } from "../../src/lib/system-command.ts";

export const ROOT = resolve(import.meta.dirname, "../..");
const HOME_DIRECTORY = homedir();
const BEGIN = "-- BEGIN omarchy-scripts";
const END = "-- END omarchy-scripts";

export const bindingsFile = process.env.HYPR_BINDINGS_LUA_FILE ?? join(HOME_DIRECTORY, ".config/hypr/bindings.lua");
export const alacrittyFile = process.env.ALACRITTY_CONFIG_FILE ?? join(HOME_DIRECTORY, ".config/alacritty/alacritty.toml");
export const alacrittyImport = "~/.config/alacritty/omarchy-scripts.toml";
export const terminalHintLinks = [
  [join(ROOT, "config/alacritty/omarchy-scripts.toml"), process.env.ALACRITTY_FRAGMENT_FILE ?? join(HOME_DIRECTORY, ".config/alacritty/omarchy-scripts.toml")],
  [join(ROOT, "src/omarchy-open-terminal-hint.ts"), process.env.OPEN_TERMINAL_HINT_FILE ?? join(HOME_DIRECTORY, ".local/bin/omarchy-open-terminal-hint")],
] as const;
export const retiredCodeHint = [
  join(ROOT, "src/omarchy-copy-code-hint.ts"),
  process.env.COPY_CODE_HINT_FILE ?? join(HOME_DIRECTORY, ".local/bin/omarchy-copy-code-hint"),
] as const;

export function backupPath(path: string): string {
  const stamp = new Date().toISOString().replace(/\D/g, "");
  const candidate = `${path}.bak.omarchy-scripts-${stamp}`;
  return existsSync(candidate) ? `${candidate}-${randomUUID()}` : candidate;
}

export function replaceFile(path: string, contents: string, mode = 0o644): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, contents, { mode, flag: "wx" });
  try {
    renameSync(temporary, path);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

export function stripBindings(contents: string): string {
  const lines = contents.split(/\r?\n/);
  const result: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (line === BEGIN) {
      if (inBlock) throw new Error("Nested omarchy-scripts markers in bindings.lua.");
      inBlock = true;
    } else if (line === END) {
      if (!inBlock) throw new Error("Unexpected omarchy-scripts closing marker in bindings.lua.");
      inBlock = false;
    } else if (!inBlock) result.push(line);
  }
  if (inBlock) throw new Error("Missing omarchy-scripts closing marker in bindings.lua.");
  const lastLine = result.findLastIndex((line, index) => index === 0 || !/^[ \t]*$/.test(line));
  return result.slice(0, lastLine + 1).join("\n");
}

export function renderBindings(): string {
  const bindings: string[] = [];
  const unbinds: string[] = [];
  const rows = readFileSync(join(ROOT, "src/manifest.tsv"), "utf8").split(/\r?\n/);
  for (const row of rows) {
    if (!row || row.startsWith("#")) continue;
    const [script, title, , modifiers, key, , args] = row.split("\t");
    if (!script?.match(/^omarchy-[a-z0-9-]+\.ts$/) || !title || !key) throw new Error("Invalid script entry in src/manifest.tsv.");
    const target = join(ROOT, "src", script);
    chmodSync(target, statSync(target).mode | 0o111);
    if (key === "NONE" || key === "-") continue;
    const shortcut = [modifiers === "NONE" || modifiers === "-" ? "" : modifiers, key].filter(Boolean).join(" ").replaceAll(" ", " + ");
    const pathname = target.startsWith(`${HOME_DIRECTORY}/`) ? `~/${target.slice(HOME_DIRECTORY.length + 1)}` : target;
    const command = args && args !== "-" ? `${pathname} ${args}` : pathname;
    unbinds.push(`hl.unbind(${JSON.stringify(shortcut)})`);
    bindings.push(`o.bind(${JSON.stringify(shortcut)}, ${JSON.stringify(title)}, ${JSON.stringify(command)})`);
  }
  return [
    BEGIN, "-- Managed by ./scripts/install.ts. Edit src/manifest.tsv, then rerun install.",
    "-- Keep new windows in the side stack.", 'hl.config({ master = { new_status = "slave" } })',
    "-- Prevent Alacritty activation requests from stealing focus.", 'o.window("^Alacritty$", { focus_on_activate = false })',
    "-- Unbind defaults before overriding them.", ...unbinds, ...bindings, END, "",
  ].join("\n");
}

function existsEntry(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

function isManagedLink(source: string, target: string): boolean {
  return lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink() === true &&
    resolve(dirname(target), readlinkSync(target)) === source;
}

export function installLink(source: string, target: string): void {
  if (isManagedLink(source, target)) return;
  mkdirSync(dirname(target), { recursive: true });
  if (existsEntry(target)) renameSync(target, backupPath(target));
  symlinkSync(source, target);
}

export function removeManagedLink(source: string, target: string): void {
  if (isManagedLink(source, target)) unlinkSync(target);
  else if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
    console.error(`Preserved unrelated symlink: ${target}`);
  }
}

export function replaceWithBackup(path: string, before: string, after: string): void {
  if (before === after) return;
  const file = statSync(path, { throwIfNoEntry: false });
  if (file && before) copyFileSync(path, backupPath(path));
  replaceFile(file ? realpathSync(path) : path, after, file ? file.mode & 0o777 : 0o644);
}

export function reloadHyprland(): void {
  const hyprctl = findCommand("hyprctl");
  if (!hyprctl) return;
  const result = spawnSync(hyprctl, ["reload"], { stdio: "ignore" });
  if (result.status !== 0) return;
  const errors = spawnSync(hyprctl, ["configerrors"], { encoding: "utf8" });
  if (errors.status !== 0 || errors.stdout.trim()) {
    throw new Error(errors.stdout?.trim() || errors.stderr?.trim() || "Could not check Hyprland configuration.");
  }
}
