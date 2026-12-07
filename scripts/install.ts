#!/usr/bin/env node

import { existsSync, readFileSync, utimesSync } from "node:fs";
import { parse } from "smol-toml";
import {
  alacrittyFile, alacrittyImport, bindingsFile, installLink, reloadHyprland, removeManagedLink, renderBindings,
  replaceWithBackup, retiredCodeHint, stripBindings, terminalHintLinks,
} from "./lib/install-config.ts";

function withAlacrittyImport(contents: string): string {
  const parsed = parse(contents);
  const general = parsed.general;
  if (typeof general === "object" && general !== null && "import" in general &&
      Array.isArray(general.import) && general.import.includes(alacrittyImport)) return contents;
  const importLine = /^(general\.import\s*=\s*\[)([^\]\r\n]*)(\][ \t]*)(\r?)$/m;
  if (!importLine.test(contents)) {
    throw new Error(`Alacritty general.import has an unsupported format in ${alacrittyFile}; expected a one-line array.`);
  }
  return contents.replace(importLine, (_line, start, items: string, end, carriageReturn) => {
    const prefix = items.trimEnd();
    const separator = !prefix.trim() || prefix.endsWith(",") ? " " : ", ";
    return `${start}${prefix}${separator}${JSON.stringify(alacrittyImport)}${end}${carriageReturn}`;
  });
}

function main(): void {
  if (!existsSync(alacrittyFile)) throw new Error(`Alacritty config missing: ${alacrittyFile}`);
  const originalAlacritty = readFileSync(alacrittyFile, "utf8");
  const updatedAlacritty = withAlacrittyImport(originalAlacritty);
  const originalBindings = existsSync(bindingsFile) ? readFileSync(bindingsFile, "utf8") : "";
  const personalBindings = stripBindings(originalBindings);
  const updatedBindings = (personalBindings ? `${personalBindings}\n\n` : "") + renderBindings();
  replaceWithBackup(bindingsFile, originalBindings, updatedBindings);
  for (const link of terminalHintLinks) installLink(...link);
  removeManagedLink(...retiredCodeHint);
  replaceWithBackup(alacrittyFile, originalAlacritty, updatedAlacritty);
  const now = new Date();
  utimesSync(alacrittyFile, now, now);
  reloadHyprland();
  console.log("Installed omarchy-scripts keybindings and personal configurations.");
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
