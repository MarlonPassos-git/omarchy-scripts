import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join } from "node:path";

function trustedOwner(uid: number): boolean {
  return uid === 0 || uid === process.getuid?.();
}

function trustedDirectory(directory: string): boolean {
  for (let path = directory; ; path = dirname(path)) {
    const { uid, mode } = statSync(path);
    if (!trustedOwner(uid)) return false;
    // A sticky parent such as /tmp cannot be used to replace an owned subdirectory.
    if ((mode & 0o022) && (path === directory || !(mode & 0o1000))) return false;
    if (dirname(path) === path) return true;
  }
}

/** Finds a command on the user's PATH outside directories mutable by other users. */
export function findCommand(program: string): string | undefined {
  for (const entry of (process.env.PATH ?? "/usr/bin:/bin").split(delimiter)) {
    if (!isAbsolute(entry)) continue;
    try {
      const directory = realpathSync(entry);
      const candidate = join(directory, program);
      const target = realpathSync(candidate);
      const file = statSync(target);
      if (!file.isFile() || !trustedOwner(file.uid) || (file.mode & 0o022)) continue;
      if (!trustedDirectory(directory) || !trustedDirectory(dirname(target))) continue;
      accessSync(target, constants.X_OK);
      return candidate;
    } catch { /* Missing or inaccessible entries do not stop the search. */ }
  }
  return undefined;
}

export function requireCommand(program: string): string {
  const path = findCommand(program);
  if (path === undefined) throw new Error(`Could not find ${program} on a trusted PATH.`);
  return path;
}
