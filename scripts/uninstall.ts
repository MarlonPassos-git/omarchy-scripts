#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { bindingsFile, reloadHyprland, removeManagedLink, replaceWithBackup, retiredCodeHint, stripBindings, terminalHintLinks } from "./lib/install-config.ts";

try {
  if (existsSync(bindingsFile)) {
    const original = readFileSync(bindingsFile, "utf8");
    const stripped = stripBindings(original);
    if (stripped !== original.trimEnd()) replaceWithBackup(bindingsFile, original, stripped ? `${stripped}\n` : "");
  }
  for (const link of [...terminalHintLinks, retiredCodeHint]) removeManagedLink(...link);
  reloadHyprland();
  console.log("Uninstalled omarchy-scripts keybindings and personal configurations.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
