import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { grammarConfig, listModels, readSettings, reviseSelection, reviseText, selectedText, writeSettings } from "../src/lib/grammar.ts";
import type { Desktop } from "../src/lib/grammar.ts";

const config = grammarConfig({ OPENAI_API_KEY: "test-secret", OPENAI_BASE_URL: "https://example.com/v1/", OPENAI_MODEL: "test-model" });
const completed: typeof fetch = async () => Response.json({ choices: [{ message: { content: "Os meninos foram à escola." }, finish_reason: "stop" }] });

test("loads a regular settings file and rejects a directory", async (context) => {
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "grammar-settings-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const missing = join(directory, "grammar.env");
  assert.deepEqual(readSettings(missing), {});
  assert.throws(() => readSettings(directory), /arquivo regular/);
  writeFileSync(missing, "OPENAI_MODEL=local-test\n");
  assert.deepEqual(readSettings(missing), { OPENAI_MODEL: "local-test" });
});

test("settings explain OpenAI permissions once and omit them when switching providers", async (context) => {
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "grammar-config-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const file = join(directory, "omarchy-scripts", "grammar.env");
  const settings = { OPENAI_API_KEY: "test-secret", OPENAI_MODEL: "test-model", GRAMMAR_AUTO_PASTE: "false" };
  writeSettings(file, settings);
  const contents = readFileSync(file, "utf8");
  assert.match(contents, /^# .*Restricted/m);
  assert.match(contents, /^# .*Request.*Chat Completions/m);
  assert.match(contents, /^# .*--models.*Read.*List models.*optional/m);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readSettings(file), settings);
  writeSettings(file, readSettings(file));
  assert.equal(readFileSync(file, "utf8").match(/Restricted/g)?.length, 1);
  assert.deepEqual(readSettings(file), settings);

  writeSettings(file, { ...settings, OPENAI_BASE_URL: "https://example.com/v1" });
  assert.doesNotMatch(readFileSync(file, "utf8"), /platform\.openai\.com|Restricted/);
});

test("lists valid model names in alphabetical order", async () => {
  const request: typeof fetch = async (url) => {
    assert.equal(url, "https://example.com/v1/models");
    return Response.json({ data: [{ id: "zeta" }, { id: "beta" }, { id: 7 }, null, { id: "alpha" }] });
  };
  assert.deepEqual(await listModels(config, request), ["alpha", "beta", "zeta"]);
  await assert.rejects(listModels(config, async () => Response.json({ data: null })), /lista de modelos inválida/);
});

test("preserves nested quote lists and link destinations during a revision", async () => {
  const text = "> > 1. [x] Veja [o guia](./guia.md).\n> - As casas caiu.";
  const output = "> > 1. [x] Consulte [o guia](./guia.md).\n> - As casas caíram.";
  const response = (content: string): typeof fetch => async () =>
    Response.json({ choices: [{ message: { content }, finish_reason: "stop" }] });
  assert.equal(await reviseText(text, config, response(output)), output);
  await assert.rejects(reviseText(text, config, response(output.replace("./guia.md", "./outro.md"))), /formatação/);
});

function session() {
  const state = { window: "0x1", clipboard: "clipboard original", primary: "os menino foi na escola", pastes: 0 };
  const desktop: Desktop = {
    activeWindow: () => state.window,
    readPrimary: () => state.primary,
    readClipboard: () => state.clipboard,
    copy: (text) => { state.clipboard = text; },
    paste: () => { state.pastes++; },
  };
  return { state, desktop };
}

test("corrects the selection through the configured endpoint and pastes the complete answer", async () => {
  const { state, desktop } = session();
  const request: typeof fetch = async (url, options) => {
    assert.equal(url, "https://example.com/v1/chat/completions");
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-secret");
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, "test-model");
    assert.equal(body.messages[0].role, "system");
    assert.deepEqual(body.messages[1], { role: "user", content: state.primary });
    return completed(url, options);
  };
  assert.equal(await reviseSelection(config, desktop, undefined, request), true);
  assert.equal(state.clipboard, "Os meninos foram à escola.");
  assert.equal(state.pastes, 1);
});

test("falls back to clipboard and prefers clipboard for remote desktop sessions", () => {
  const { state, desktop } = session();
  state.primary = "";
  assert.equal(selectedText(desktop), state.clipboard);
  state.primary = "seleção local antiga";
  desktop.clipboardFirst = () => true;
  assert.equal(selectedText(desktop), state.clipboard);
  state.clipboard = "";
  state.primary = "";
  assert.throws(() => selectedText(desktop), /Sem texto/);
});

test("copies without pasting when focus changes, focus is unknown or paste is disabled", async () => {
  for (const mode of ["changed", "unknown", "disabled"]) {
    const { state, desktop } = session();
    if (mode === "unknown") state.window = "";
    const request: typeof fetch = async (...args) => {
      if (mode === "changed") state.window = "0x2";
      return completed(...args);
    };
    assert.equal(await reviseSelection({ ...config, autoPaste: mode !== "disabled" }, desktop, undefined, request), false);
    assert.equal(state.pastes, 0);
    assert.equal(state.clipboard, "Os meninos foram à escola.");
  }
});

test("preserves clipboard and does not paste on provider errors, incomplete or empty answers", async () => {
  const responses = [
    new Response("test-secret and private input", { status: 401 }),
    new Response("private input", { status: 429 }),
    Response.json({ choices: [{ message: { content: "partial" }, finish_reason: "length" }] }),
    Response.json({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }),
    Response.json({ error: { message: "private input" } }),
    new Response("not json"),
  ];
  for (const response of responses) {
    const { state, desktop } = session();
    await assert.rejects(reviseSelection(config, desktop, undefined, async () => response), (error: Error) => {
      assert.doesNotMatch(error.message, /test-secret|private input/);
      return true;
    });
    assert.equal(state.clipboard, "clipboard original");
    assert.equal(state.pastes, 0);
  }
});

test("reports a paste failure with the correction still available in clipboard", async () => {
  const { state, desktop } = session();
  desktop.paste = () => { throw new Error("wtype failed"); };
  await assert.rejects(reviseSelection(config, desktop, undefined, completed), /Use Ctrl \+ V/);
  assert.equal(state.clipboard, "Os meninos foram à escola.");
});

test("rejects empty input without calling the provider and redacts network errors", async () => {
  await assert.rejects(reviseText("  ", config, async () => { throw new Error("unexpected"); }), /Texto vazio/);
  await assert.rejects(reviseText("texto", config, async () => { throw new Error("test-secret"); }), /^Error: Falha na API:/);
});

test("validates endpoint, credentials, timeout and boolean settings", () => {
  assert.throws(() => grammarConfig({}), /OPENAI_API_KEY/);
  for (const endpoint of ["file:///tmp/test", "https://user:secret@example.com", "https://example.com?key=secret"]) {
    assert.throws(() => grammarConfig({ OPENAI_API_KEY: "key", OPENAI_BASE_URL: endpoint }), /OPENAI_BASE_URL inválida/);
  }
  assert.throws(() => grammarConfig({ OPENAI_API_KEY: "key", GRAMMAR_TIMEOUT_MS: "NaN" }), /GRAMMAR_TIMEOUT_MS/);
  assert.throws(() => grammarConfig({ OPENAI_API_KEY: "key", GRAMMAR_AUTO_PASTE: "yes" }), /GRAMMAR_AUTO_PASTE/);
});

test("CLI uses a saved configuration and prints only the correction without desktop commands", async () => {
  const { createServer } = await import("node:http");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  let fail = false;
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    assert.equal(request.url, "/v1/chat/completions");
    assert.equal(request.headers.authorization, "Bearer saved-test-key");
    assert.equal(JSON.parse(body).model, "local-test");
    assert.equal(JSON.parse(body).messages[1].content, "os menino foi na escola");
    if (fail) { response.writeHead(401).end("saved-test-key and private text"); return; }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ choices: [{ message: { content: "Os meninos foram à escola." }, finish_reason: "stop" }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const directory = mkdtempSync(join(tmpdir(), "grammar-test-"));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const file = join(directory, "grammar.env");
    writeFileSync(file, `OPENAI_API_KEY="saved-test-key"\nOPENAI_BASE_URL="http://127.0.0.1:${address.port}/v1"\nOPENAI_MODEL="local-test"\n`, { mode: 0o600 });
    // Missing Wayland tools ensures stdout mode has no clipboard or keyboard dependency.
    const env = {
      ...process.env,
      PATH: directory,
      OPENAI_BASE_URL: "http://127.0.0.1:1",
      OPENAI_API_KEY: "environment-key",
      OPENAI_MODEL: "environment-model",
      GRAMMAR_TIMEOUT_MS: "invalid",
      GRAMMAR_AUTO_PASTE: "invalid",
    };
    const args = ["src/omarchy-grammar.ts", "--config", file, "--stdout", "os menino foi na escola"];
    const run = promisify(execFile);
    const result = await run(process.execPath, args, { env });
    assert.equal(result.stdout, "Os meninos foram à escola.\n");
    assert.equal(result.stderr, "");
    fail = true;
    await assert.rejects(run(process.execPath, args, { env }), (error: Error & { stdout?: string; stderr?: string }) => {
      assert.equal(error.stdout, "");
      assert.match(error.stderr ?? "", /HTTP 401/);
      assert.doesNotMatch(error.stderr ?? "", /saved-test-key|private text/);
      return true;
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    rmSync(directory, { recursive: true });
  }
});

test("desktop errors offer the active settings file only when editing can help", async (context) => {
  const { execFile } = await import("node:child_process");
  const { createServer } = await import("node:http");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { promisify } = await import("node:util");
  const directory = mkdtempSync(join(tmpdir(), "grammar-notify-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const log = join(directory, "notifications");
  const opener = join(directory, "xdg-open");
  writeFileSync(opener, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(directory, "omarchy"), `#!${process.execPath}
require("node:fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + "\\n");
`, { mode: 0o755 });
  let status = 401;
  const server = createServer((_request, response) => response.writeHead(status).end("test-secret and private input"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const file = join(directory, "custom settings.env");
  writeFileSync(file, `OPENAI_API_KEY=test-secret\nOPENAI_BASE_URL=http://127.0.0.1:${address.port}\n`);
  const script = resolve("src/omarchy-grammar.ts");
  const run = async (...args: string[]): Promise<string[][]> => {
    writeFileSync(log, "");
    await assert.rejects(promisify(execFile)(process.execPath, [script, ...args, "private input"], {
      cwd: directory, env: { PATH: directory, XDG_CONFIG_HOME: directory },
    }), { code: 1 });
    const contents = readFileSync(log, "utf8").trim();
    assert.doesNotMatch(contents, /test-secret|private input/);
    return contents ? contents.split("\n").map((line) => JSON.parse(line)) : [];
  };

  const args = ["--config", "custom settings.env"];
  const [progress, failure] = await run(...args);
  assert.ok(!progress.includes("--action"));
  assert.match(failure[3], /HTTP 401/);
  assert.deepEqual(failure.slice(failure.indexOf("--action")), ["--action", "Editar configuração", opener, "--with", file]);
  assert.deepEqual(await run(...args, "--stdout"), []);

  status = 429;
  const quota = (await run(...args)).at(-1);
  assert.ok(quota && quota[3].includes("429") && !quota.includes("--action"));
  writeFileSync(file, "OPENAI_MODEL=test\n");
  const [invalid] = await run(...args);
  assert.ok(invalid.includes("Editar configuração") && invalid.includes(file));
  const [missing] = await run();
  assert.ok(missing.includes("Configurar") && missing.includes("--configure"));
  assert.equal(missing.at(-1), join(directory, "omarchy-scripts", "grammar.env"));
});

test("request timeout aborts a provider that does not respond", async () => {
  const { createServer } = await import("node:http");
  const server = createServer(() => {});
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await assert.rejects(reviseText("texto", { ...config, baseUrl: `http://127.0.0.1:${address.port}`, timeoutMs: 50 }), /tempo limite/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("Luna revisions disable reasoning for endpoints that add function tools", async () => {
  for (const model of ["gpt-6-luna", "openai/gpt-6-luna"]) {
    const request: typeof fetch = async (url, options) => {
      const body = JSON.parse(String(options?.body));
      assert.equal(body.reasoning_effort, "none");
      return completed(url, options);
    };
    assert.equal(await reviseText("os menino foi na escola", { ...config, model }, request), "Os meninos foram à escola.");
  }
});

test("clipboard copying completes while the background owner retains its output handles", async () => {
  const { copyGrammarText } = await import("../src/lib/grammar-desktop.ts");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "grammar-clipboard-test-"));
  const previousPath = process.env.PATH;
  const captured = join(directory, "clipboard.txt");
  const ownerPid = join(directory, "owner.pid");
  const ownerCode = "setInterval(() => {}, 1000); setTimeout(() => process.exit(), 10000);";
  writeFileSync(join(directory, "wl-copy"), `#!${process.execPath}
const fs = require('node:fs');
const {spawn} = require('node:child_process');
fs.writeFileSync(${JSON.stringify(captured)}, fs.readFileSync(0));
const owner = spawn(process.execPath, ['-e', ${JSON.stringify(ownerCode)}], {stdio: 'inherit', detached: true});
fs.writeFileSync(${JSON.stringify(ownerPid)}, String(owner.pid));
owner.unref();
`, { mode: 0o755 });
  try {
    process.env.PATH = directory;
    copyGrammarText("Texto revisado com acentuação.\nSegunda linha.");
    assert.equal(readFileSync(captured, "utf8"), "Texto revisado com acentuação.\nSegunda linha.");
    writeFileSync(join(directory, "wl-copy"), `#!${process.execPath}\nprocess.exit(1);\n`, { mode: 0o755 });
    assert.throws(() => copyGrammarText("texto"), /Falha ao copiar/);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    cleanupClipboardOwner(directory, ownerPid);
  }
});

function cleanupClipboardOwner(directory: string, ownerPid: string): void {
  try {
    process.kill(Number(readFileSync(ownerPid, "utf8")), "SIGTERM");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  } finally {
    rmSync(directory, { recursive: true });
  }
}

test("retains original CRLF, boundary whitespace, Markdown hard breaks and protected content", async () => {
  const text = '\r\n  Oi pessoal  \r\n\r\n  - os menino foi\r\n  - veja [o guia](./docs/guia.md) e `npm run typecheck`\r\n\r\n```ts\nconst value = "nao alterar";\n```\r\n';
  const answer = 'Oi, pessoal\n\n  - os meninos foram\n  - veja [o guia](./docs/guia.md) e `npm run typecheck`\n\n```ts\nconst value = "nao alterar";\n```';
  const request: typeof fetch = async () => Response.json({ choices: [{ finish_reason: "stop", message: { content: answer } }] });
  const result = await reviseText(text, config, request);
  assert.equal(result, text.replace('Oi pessoal', 'Oi, pessoal').replace('os menino foi', 'os meninos foram'));
});

test("rejects changed line breaks, lists, indentation, markup, links or code before copying", async () => {
  const cases = [
    ['Oi\n\nTudo bem?', 'Oi, tudo bem?'],
    ['- texto errado', '1. Texto corrigido'],
    ['Primeiro\n  segundo', 'Primeiro\nsegundo'],
    ['texto **importante**', 'texto importante'],
    ['• texto errado', '- Texto corrigido'],
    ['- [ ] tarefa pendente', '- [x] tarefa pendente'],
    ['Valeu 👍🏽', 'Valeu 👍'],
    ['feito ✅', 'feito'],
    ['veja https://example.com/original', 'veja https://example.com/alterado'],
    ['veja [guia](./original.md)', 'veja [guia](./outro.md)'],
    ['rode `npm test`', 'rode `npm run test`'],
    ['```ts\nconst x = 1;\n```', '```ts\nconst x = 2;\n```'],
    ['| nome | valor |\n| --- | --- |', 'nome: valor\n---'],
  ];
  for (const [text, answer] of cases) {
    const { state, desktop } = session();
    const request: typeof fetch = async () => Response.json({ choices: [{ finish_reason: "stop", message: { content: answer } }] });
    await assert.rejects(reviseSelection(config, desktop, text, request), /alterou a formatação/);
    assert.equal(state.clipboard, 'clipboard original');
    assert.equal(state.pastes, 0);
  }
});

test("a rich clipboard revision keeps its HTML alongside plain text through the desktop flow", async () => {
  const { state, desktop } = session();
  state.primary = '';
  state.clipboard = 'os menino foi\n\nconfig: true';
  const html = '<p style="color:red">os menino foi</p><p><code>config: true</code></p>';
  desktop.readHtml = () => html;
  let copied: {text: string; html: string} | undefined;
  desktop.copyHtml = async (text, html) => { copied = {text, html}; };
  const request: typeof fetch = async (_url, options) => {
    const segments = JSON.parse(JSON.parse(String(options?.body)).messages[1].content) as {id: number; text: string; locked: boolean}[];
    assert.equal(segments[1].locked, true);
    return Response.json({ choices: [{finish_reason: 'stop', message: {content: JSON.stringify(segments.map(({id, text}) => ({id, text: text.replace('os menino foi', 'Os meninos foram')})))}}] });
  };
  assert.equal(await reviseSelection({...config, autoPaste: false}, desktop, undefined, request), false);
  assert.deepEqual(copied, {text: 'Os meninos foram\n\nconfig: true', html: html.replace('os menino foi', 'Os meninos foram')});
  assert.equal(state.clipboard, 'os menino foi\n\nconfig: true');
  assert.equal(state.pastes, 0);
});

test("copies and pastes rich text when the provider wraps its JSON in Markdown", async () => {
  const answer = JSON.stringify([{ id: 0, text: "Os meninos foram à escola." }]);
  for (const content of ["```json\n" + answer + "\n```", "\uFEFF ```\r\n" + answer + "\r\n```\n"]) {
    const { state, desktop } = session();
    desktop.readHtml = () => `<strong>${state.primary}</strong>`;
    desktop.copyHtml = async (text, html) => {
      assert.equal(html, "<strong>Os meninos foram à escola.</strong>");
      state.clipboard = text;
    };
    let requests = 0;
    const request: typeof fetch = async () => {
      requests++;
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    };

    assert.equal(await reviseSelection(config, desktop, undefined, request), true);
    assert.equal(requests, 1);
    assert.equal(state.clipboard, "Os meninos foram à escola.");
    assert.equal(state.pastes, 1);
  }
});

test("retries unreadable rich-text JSON once and only copies a valid revision", async () => {
  const valid = JSON.stringify([{ id: 0, text: "Os meninos foram à escola." }]);
  for (const scenario of ["recovers", "still unreadable", "changes the segment ID"] as const) {
    const { state, desktop } = session();
    desktop.readHtml = () => `<strong>${state.primary}</strong>`;
    desktop.copyHtml = async (text, html) => {
      assert.equal(html, "<strong>Os meninos foram à escola.</strong>");
      state.clipboard = text;
    };
    const unreadable = `Dados inválidos\n${valid}`;
    const unsafe = '[{"id":1,"text":"Os meninos foram à escola."}]';
    const second = { recovers: valid, "still unreadable": unreadable, "changes the segment ID": unsafe }[scenario];
    const answers = [unreadable, second];
    let requests = 0;
    const request: typeof fetch = async (_url, options) => {
      assert.equal(state.clipboard, "clipboard original");
      assert.equal(state.pastes, 0);
      const { messages } = JSON.parse(String(options?.body));
      assert.deepEqual(JSON.parse(messages[1].content), [{ id: 0, text: state.primary, locked: false }]);
      const content = answers[requests++];
      assert.ok(content);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    };

    const revision = reviseSelection(config, desktop, undefined, request);
    if (scenario === "recovers") {
      assert.equal(await revision, true);
      assert.equal(state.clipboard, "Os meninos foram à escola.");
      assert.equal(state.pastes, 1);
    } else {
      await assert.rejects(revision, /revisão de HTML inválida|trecho de HTML inválido/);
      assert.equal(state.clipboard, "clipboard original");
      assert.equal(state.pastes, 0);
    }
    assert.equal(requests, 2);
  }
});

test("rich clipboard sends both formats to a Node clipboard owner", async (context) => {
  const { copyGrammarHtml } = await import("../src/lib/grammar-desktop.ts");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "grammar-clipboard-test-"));
  context.after(() => rmSync(directory, { recursive: true }));
  const owner = join(directory, "owner.ts");
  const result = join(directory, "formats.json");
  writeFileSync(owner, `import { readFileSync, writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(result)}, readFileSync(0));
console.log("READY");
`);
  await copyGrammarHtml("Texto revisado.", "<p>Texto revisado.</p>", owner);
  const saved = JSON.parse(readFileSync(result, "utf8"));
  assert.equal(Buffer.from(saved["text/html"], "base64").toString(), "<p>Texto revisado.</p>");
  assert.equal(Buffer.from(saved["text/plain"], "base64").toString(), "Texto revisado.");
  assert.equal(saved["text/plain;charset=utf-8"], saved["text/plain"]);
});
