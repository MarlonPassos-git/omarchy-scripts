#!/usr/bin/node

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { requireCommand } from "./lib/system-command.ts";

export type HintAction = {
  program: string;
  args: string[];
} | { chromeUrl: string };

type ChromeWindow = {
  address: string;
  class: string;
  mapped: boolean;
  hidden: boolean;
  focusHistoryID: number;
};

type FileSystem = {
  exists(path: string): boolean;
};

const fileSystem: FileSystem = {
  exists: existsSync,
};

function trimFromStart(value: string, characters: string): string {
  let index = 0;
  while (index < value.length && characters.includes(value[index])) index += 1;
  return value.slice(index);
}

function trimFromEnd(value: string, characters: string): string {
  let index = value.length;
  while (index > 0 && characters.includes(value[index - 1])) index -= 1;
  return value.slice(0, index);
}

function expandHome(path: string, home: string): string {
  return path === "~" ? home : path.startsWith("~/") ? resolve(home, path.slice(2)) : path;
}

export function resolveHintAction(
  rawTarget: string,
  home = homedir(),
  fs: FileSystem = fileSystem,
): HintAction {
  if (/^chrome:\/\/.+/i.test(rawTarget) && !/[^\x21-\x7e]/.test(rawTarget)) {
    return { chromeUrl: rawTarget };
  }

  let target = rawTarget;
  // Path hints include delimiters because Alacritty's DFA has no lookaround.
  const candidate = trimFromStart(target, " \t\r\n\"'`(<[=:");
  if (candidate.startsWith("/") || candidate.startsWith("~/")) {
    target = trimFromEnd(candidate, " \t\r\n\"'`()[]{}<>:,;!?.");
  }

  if (target.startsWith("file:")) {
    const uri = new URL(target);
    if (uri.hostname && uri.hostname !== "localhost") {
      return { program: "xdg-open", args: [target] };
    }
    target = decodeURIComponent(uri.pathname);
  } else if (!target.startsWith("/") && !target.startsWith("~/")) {
    return { program: "xdg-open", args: [target] };
  }

  let path = expandHome(target, home);
  if (!fs.exists(path)) {
    const trimmed = trimFromEnd(path, ".,;!?");
    if (fs.exists(trimmed)) path = trimmed;
  }
  if (!fs.exists(path)) {
    return { program: "notify-send", args: ["Arquivo não encontrado", path] };
  }
  return { program: "xdg-open", args: [path] };
}

function hyprlandOutput(...args: string[]): string {
  const result = spawnSync(requireCommand("hyprctl"), args, { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || "Falha ao consultar o Hyprland.");
  return result.stdout.trim();
}

function findChromeWindow(): ChromeWindow | undefined {
  const windows: ChromeWindow[] = JSON.parse(hyprlandOutput("clients", "-j"));
  return windows
    .filter((window) => window.class === "google-chrome" && window.mapped && !window.hidden)
    .sort((first, second) => first.focusHistoryID - second.focusHistoryID)[0];
}

async function openChromeUrl(url: string): Promise<number> {
  let window = findChromeWindow();
  if (!window) {
    const chrome = spawn(requireCommand("google-chrome-stable"), ["--new-window"], { detached: true, stdio: "ignore" });
    await new Promise<void>((resolve, reject) => {
      chrome.once("spawn", resolve);
      chrome.once("error", reject);
    });
    chrome.unref();
    const deadline = performance.now() + 5000;
    while (!window && performance.now() < deadline) {
      await delay(100);
      window = findChromeWindow();
    }
  }
  if (!window || !/^0x[0-9a-f]+$/i.test(window.address)) {
    throw new Error("Janela do Google Chrome não encontrada.");
  }

  hyprlandOutput("dispatch", `hl.dsp.focus({ window = "address:${window.address}" })`);
  // Desktop Chrome ignores internal URLs passed as command-line arguments.
  typeInChrome(window.address, ["-M", "ctrl", "-k", "t", "-m", "ctrl", "-s", "400"]);
  typeInChrome(window.address, ["-M", "ctrl", "-k", "l", "-m", "ctrl", "-s", "100"]);
  // wtype 0.4 assigns one keycode per character. Keep batches below keycode 14,
  // where Chromium can interpret a printable character as Backspace.
  const batchSize = 13;
  for (let offset = 0; offset < url.length; offset += batchSize) {
    typeInChrome(window.address, ["-s", "25", "-d", "10", "--", url.slice(offset, offset + batchSize)]);
  }
  typeInChrome(window.address, ["-s", "75", "-k", "Return"]);
  return 0;
}

function typeInChrome(address: string, args: string[]): void {
  const active: ChromeWindow = JSON.parse(hyprlandOutput("activewindow", "-j"));
  if (active.address !== address || active.class !== "google-chrome") {
    throw new Error("A janela do Google Chrome perdeu o foco.");
  }
  if (runCommand("wtype", args) !== 0) throw new Error("Falha ao enviar teclas ao Google Chrome.");
}

function runCommand(program: string, args: string[]): number {
  const result = spawnSync(requireCommand(program), args, { stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

export async function runHint(rawTarget: string): Promise<number> {
  const action = resolveHintAction(rawTarget);
  try {
    if ("chromeUrl" in action) return await openChromeUrl(action.chromeUrl);
    return runCommand(action.program, action.args);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  }
}

export async function main(args: string[]): Promise<number> {
  if (args.length !== 1) {
    console.error("target: expected one URL or path argument");
    return 2;
  }
  return runHint(args[0]);
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
