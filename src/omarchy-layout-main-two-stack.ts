#!/usr/bin/node

import { execFileSync, spawnSync } from "node:child_process";
import { findCommand, requireCommand } from "./lib/system-command.ts";

function hypr(...args: string[]): string {
  return execFileSync(requireCommand("hyprctl"), args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function readHypr(command: string): unknown {
  try {
    return JSON.parse(hypr(command, "-j"));
  } catch (error) {
    throw new Error(`${command} unavailable; expected a Hyprland JSON response.`, { cause: error });
  }
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function dispatch(expression: string): void {
  hypr("dispatch", expression);
}

function setLayout(workspace: string, layout: "master" | "dwindle"): void {
  hypr("eval", `hl.workspace_rule({ workspace = ${JSON.stringify(workspace)}, layout = "${layout}" })`);
}

function notify(title: string, message: string, urgency = "low"): void {
  const notifier = findCommand("notify-send");
  if (notifier) spawnSync(notifier, ["-u", urgency, title, message], { stdio: "ignore" });
}

function main(): void {
  const workspace = object(readHypr("activeworkspace"));
  if (typeof workspace.name !== "string" || !workspace.name || typeof workspace.tiledLayout !== "string") {
    throw new Error("activeworkspace must include a name and a tiled layout.");
  }
  let selector = workspace.type === "special" ? workspace.name : `name:${workspace.name}`;
  if (typeof workspace.id === "number" && workspace.id > 0 && Number.isSafeInteger(workspace.id)) {
    selector = String(workspace.id);
  }
  if (workspace.tiledLayout === "master") {
    setLayout(selector, "dwindle");
    notify("Tiled stack layout disabled", `Workspace ${workspace.name} returned to dwindle.`);
    return;
  }

  const activeAddress = object(readHypr("activewindow")).address;
  const clients = readHypr("clients");
  if (typeof activeAddress !== "string" || !/^0x[\da-f]+$/i.test(activeAddress) || !Array.isArray(clients)) {
    throw new Error("No active window or client list available.");
  }
  const addresses = clients.map(object).flatMap((client) => {
    const address = client.address;
    return object(client.workspace).name === workspace.name && client.mapped === true &&
      typeof address === "string" && /^0x[\da-f]+$/i.test(address) ? [address] : [];
  });
  if (addresses.length < 2 || !addresses.includes(activeAddress)) {
    throw new Error("Focus a window on a workspace with at least two mapped windows.");
  }

  for (const address of addresses) dispatch(`hl.dsp.window.float({ action = "off", window = "address:${address}" })`);
  setLayout(selector, "master");
  for (const message of ["orientationleft", "mfact exact 0.76"]) dispatch(`hl.dsp.layout(${JSON.stringify(message)})`);
  const focus = `hl.dsp.focus({ window = "address:${activeAddress}" })`;
  dispatch(focus);
  dispatch('hl.dsp.layout("swapwithmaster master ignoremaster")');
  dispatch(focus);
  notify("Tiled stack layout applied", "Focused window is master; other windows stack on the right.");
}

if (import.meta.main) {
  try { main(); } catch (error) {
    notify("Layout failed", error instanceof Error ? error.message : String(error), "normal");
    process.exitCode = 1;
  }
}
