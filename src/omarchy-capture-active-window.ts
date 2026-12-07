#!/usr/bin/node

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { requireCommand } from "./lib/system-command.ts";

function screenshotDirectory(): string {
  const home = homedir();
  if (process.env.OMARCHY_SCREENSHOT_DIR) return process.env.OMARCHY_SCREENSHOT_DIR;
  const config = join(process.env.XDG_CONFIG_HOME || join(home, ".config"), "user-dirs.dirs");
  try {
    const match = /^XDG_PICTURES_DIR="((?:[^"\\]|\\.)*)"$/m.exec(readFileSync(config, "utf8"));
    if (match) return match[1].replace(/^\$HOME(?=\/|$)/, home).replace(/\\(["\\`$])/g, "$1");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return process.env.XDG_PICTURES_DIR || join(home, "Pictures");
}

function geometryPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}

function filename(): string {
  const timestamp = new Date();
  const part = (value: number) => String(value).padStart(2, "0");
  const date = [timestamp.getFullYear(), part(timestamp.getMonth() + 1), part(timestamp.getDate())].join("-");
  const time = [timestamp.getHours(), timestamp.getMinutes(), timestamp.getSeconds()].map(part).join("-");
  return `screenshot-${date}_${time}.png`;
}

function main(): void {
  const window: { at?: unknown; size?: unknown } = JSON.parse(execFileSync(requireCommand("hyprctl"), ["activewindow", "-j"], { encoding: "utf8" }));
  if (!geometryPair(window?.at) || !geometryPair(window.size) || window.size.some((value) => value <= 0)) {
    throw new Error("activewindow must include at:[x,y] and size:[w,h]");
  }
  const directory = screenshotDirectory();
  mkdirSync(directory, { recursive: true });
  const file = join(directory, filename());
  execFileSync(requireCommand("grim"), ["-g", `${window.at.join(",")} ${window.size.join("x")}`, file], { stdio: "inherit" });
  // The clipboard owner can outlive this command.
  execFileSync(requireCommand("wl-copy"), ["--type", "image/png"], { input: readFileSync(file), stdio: ["pipe", "ignore", "inherit"] });
  const homePrefix = `${homedir()}/`;
  const display = file.startsWith(homePrefix) ? `~/${file.slice(homePrefix.length)}` : file;
  execFileSync(requireCommand("omarchy"), ["notification", "send", "Active window screenshot saved", display, "-t", "3000", "--image", file], { stdio: "inherit" });
}

if (import.meta.main) {
  try { main(); } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
