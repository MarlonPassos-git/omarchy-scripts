import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestContext } from "node:test";

export const ROOT = resolve(import.meta.dirname, "..");

export function systemFixture(context: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "omarchy-system-test-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const bin = join(directory, "bin");
  mkdirSync(bin);
  return {
    directory,
    env: { ...process.env, HOME: directory, XDG_CONFIG_HOME: join(directory, ".config"), PATH: `${bin}:${process.env.PATH}` },
    fake(name: string, code: string): void {
      writeFileSync(join(bin, name), `#!${process.execPath}\n${code}\n`, { mode: 0o755 });
    },
    run(script: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) {
      return spawnSync(process.execPath, [join(ROOT, script), ...args], {
        cwd: ROOT, env: { ...this.env, ...env }, encoding: "utf8", timeout: 8_000,
      });
    },
  };
}
