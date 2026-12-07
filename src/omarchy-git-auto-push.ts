#!/usr/bin/node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findCommand } from "./lib/system-command.ts";

const gitExecutable = findCommand("git");

function git(directory: string, ...args: string[]): string | undefined {
  if (!gitExecutable) return undefined;
  const result = spawnSync(gitExecutable, ["-C", directory, ...args], { encoding: "utf8" });
  if (result.status === 0) return result.stdout.trimEnd();
  return undefined;
}

function destination(url: string | undefined): string | undefined {
  if (!url || /[\r\n]/.test(url)) return undefined;
  const protocol = /^(?:https?|ssh):\/\/(?:[^/@]+@)?(.+)$/.exec(url);
  const scp = /^[^@/:]+@([^:]+):(.+)$/.exec(url);
  const identity = protocol?.[1] ?? (scp ? `${scp[1]}/${scp[2]}` : undefined);
  return identity?.replace(/\.git$/, "");
}

function skip(root: string, reason: string): boolean {
  console.log(`Skip ${root}: ${reason}.`);
  return true;
}

function error(root: string, reason: string): boolean {
  console.error(`Error ${root}: ${reason}.`);
  return false;
}

function pushIfAhead(root: string, branch: string, remote: string, dryRun: boolean): boolean {
  if (!gitExecutable) return false;
  const divergence = git(root, "rev-list", "--left-right", "--count", "HEAD...@{upstream}");
  const counts = /^(\d+)\s+(\d+)$/.exec(divergence ?? "");
  if (!counts) return error(root, "unreadable upstream divergence");
  if (counts[2] !== "0") return skip(root, `${counts[2]} commit(s) behind upstream`);
  if (counts[1] === "0") return skip(root, "already up to date");
  console.log(`Push ${root}: HEAD -> ${remote}/${branch}`);
  const args = ["-C", root, "push", "--porcelain", ...(dryRun ? ["--dry-run"] : []), "--", remote, `HEAD:refs/heads/${branch}`];
  return spawnSync(gitExecutable, args, { stdio: "inherit" }).status === 0;
}

function processRepository(policy: string, path: string, expected: string, dryRun: boolean): boolean {
  const root = git(path, "rev-parse", "--show-toplevel");
  if (!root) return error(path, "not a Git worktree");
  const branch = git(root, "symbolic-ref", "--quiet", "--short", "HEAD");
  if (!branch) return skip(root, "detached HEAD");
  const upstream = git(root, "rev-parse", "--abbrev-ref", "@{upstream}");
  if (!upstream) return skip(root, "no upstream");
  const slash = upstream.indexOf("/");
  if (slash < 1) return error(root, "expected a remote tracking branch");
  const remote = upstream.slice(0, slash);
  const tracked = upstream.slice(slash + 1);
  if (tracked !== branch) return skip(root, `upstream branch is ${tracked}`);
  if (policy === "work" && (branch === "main" || branch === "master")) return skip(root, "protected work branch");
  if (policy === "work" && remote !== "origin") return skip(root, `work remote is ${remote}`);
  const actual = destination(git(root, "remote", "get-url", "--push", "--all", remote));
  if (!actual) return error(root, "expected exactly one supported push URL");
  if (actual !== expected) return error(root, `destination is ${actual}, expected ${expected}`);
  return pushIfAhead(root, branch, remote, dryRun);
}

function processLine(line: string, dryRun: boolean): boolean {
  const [policy, directory, expected, ...extra] = line.split("|");
  if (!directory || !expected || extra.some(Boolean)) {
    console.error("Invalid config line: expected policy|path|destination.");
    return false;
  }
  if (policy !== "personal" && policy !== "work") {
    console.error(`Invalid policy ${policy}: expected personal or work.`);
    return false;
  }
  return processRepository(policy, directory, expected, dryRun);
}

function main(args: string[]): number {
  const dryRun = args.length === 1 && args[0] === "--dry-run";
  if (args.length && !dryRun) {
    console.error(`Invalid arguments: ${args.join(" ")}; expected no arguments or --dry-run.`);
    return 2;
  }
  const config = process.env.GIT_AUTO_PUSH_CONFIG || join(homedir(), ".config/git-auto-push/repositories.conf");
  if (!existsSync(config)) {
    console.error(`Missing config: ${config}; expected policy|path|destination lines.`);
    return 2;
  }
  let failures = 0;
  for (const line of readFileSync(config, "utf8").split(/\r?\n/)) {
    if (line.trim() && !line.trimStart().startsWith("#") && !processLine(line, dryRun)) failures++;
  }
  return Math.min(failures, 125);
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
