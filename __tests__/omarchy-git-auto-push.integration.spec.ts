import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { systemFixture } from "./system-fixture.ts";

const REMOTE = "git@bitbucket.org:team/example.git";

function gitFixture(context: TestContext) {
  const fixture = systemFixture(context);
  const config = join(fixture.directory, "repositories.conf");
  const push = join(fixture.directory, "push.json");
  fixture.fake("git", `
const fs = require("node:fs");
const [, root, command, arg, ...rest] = process.argv.slice(2);
switch (command + " " + arg) {
  case "rev-parse --show-toplevel": console.log(root); break;
  case "symbolic-ref --quiet": console.log(process.env.TEST_BRANCH); break;
  case "rev-parse --abbrev-ref": console.log(process.env.TEST_UPSTREAM); break;
  case "remote get-url": console.log(process.env.TEST_REMOTE); break;
  case "rev-list --left-right": console.log(process.env.TEST_DIVERGENCE); break;
  case "push --porcelain": fs.writeFileSync(process.env.TEST_PUSH, JSON.stringify(rest)); break;
  default: throw Error("Unexpected git operation");
}
`);
  writeFileSync(config, `work|${fixture.directory}/repo|bitbucket.org/team/example\n`);
  return {
    push,
    configure: (content: string) => writeFileSync(config, content),
    run: (overrides: NodeJS.ProcessEnv = {}) => fixture.run("src/omarchy-git-auto-push.ts", ["--dry-run"], {
      GIT_AUTO_PUSH_CONFIG: config, TEST_PUSH: push, TEST_BRANCH: "feature/demo",
      TEST_UPSTREAM: "origin/feature/demo", TEST_REMOTE: REMOTE, TEST_DIVERGENCE: "2 0", ...overrides,
    }),
  };
}

test("uses the matching upstream and sends a dry run for a work feature branch", (context) => {
  const fake = gitFixture(context);
  const result = fake.run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /HEAD -> origin\/feature\/demo/);
  assert.deepEqual(JSON.parse(readFileSync(fake.push, "utf8")), ["--dry-run", "--", "origin", "HEAD:refs/heads/feature/demo"]);
});

test("skips protected branches and branches that are behind their upstream", (context) => {
  const fake = gitFixture(context);
  const protectedBranch = fake.run({ TEST_BRANCH: "main", TEST_UPSTREAM: "origin/main" });
  assert.equal(protectedBranch.status, 0);
  assert.match(protectedBranch.stdout, /protected work branch/);
  const behind = fake.run({ TEST_DIVERGENCE: "2 1" });
  assert.equal(behind.status, 0);
  assert.match(behind.stdout, /behind upstream/);
  assert.equal(existsSync(fake.push), false);
});

test("refuses changed or multiple push destinations", (context) => {
  const fake = gitFixture(context);
  const changed = fake.run({ TEST_REMOTE: "git@example.org:other/repo.git" });
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /destination is example.org\/other\/repo/);
  const multiple = fake.run({ TEST_REMOTE: `${REMOTE}\ngit@example.org:other/repo.git` });
  assert.equal(multiple.status, 1);
  assert.match(multiple.stderr, /exactly one supported push URL/);
  assert.equal(existsSync(fake.push), false);
});

test("skips repositories without a usable tracking branch and rejects invalid divergence", (context) => {
  const fake = gitFixture(context);
  const cases = [
    [{ TEST_BRANCH: "" }, 0, /detached HEAD/],
    [{ TEST_UPSTREAM: "" }, 0, /no upstream/],
    [{ TEST_UPSTREAM: "origin" }, 1, /expected a remote tracking branch/],
    [{ TEST_UPSTREAM: "mirror/feature/demo" }, 0, /work remote is mirror/],
    [{ TEST_UPSTREAM: "origin/another" }, 0, /upstream branch is another/],
    [{ TEST_DIVERGENCE: "0 0" }, 0, /already up to date/],
    [{ TEST_DIVERGENCE: "unknown" }, 1, /unreadable upstream divergence/],
  ] as const;
  for (const [environment, status, message] of cases) {
    const result = fake.run(environment);
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, message);
    assert.equal(existsSync(fake.push), false);
  }
});

test("counts invalid configuration entries while ignoring blank lines and comments", (context) => {
  const fake = gitFixture(context);
  fake.configure("\n  # skip\nmissing-fields\nunknown|/repo|example.org/repo\n");
  const result = fake.run();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /expected policy\|path\|destination/);
  assert.match(result.stderr, /expected personal or work/);
  assert.equal(existsSync(fake.push), false);
});
