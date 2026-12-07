import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findCommand } from "./system-command.ts";

export function copyGrammarText(text: string): void {
  const wlCopy = findCommand("wl-copy");
  if (!wlCopy) throw new Error("Falha ao copiar o texto com wl-copy.");
  const result = spawnSync(wlCopy, ["--type", "text/plain;charset=utf-8"], {
    input: text,
    encoding: "utf8",
    timeout: 5000,
    // wl-copy's background owner retains inherited pipes after the parent exits.
    stdio: ["pipe", "ignore", "ignore"],
  });
  if (result.error || result.status !== 0) throw new Error("Falha ao copiar o texto com wl-copy.");
}

/** Offers HTML and plain text together; wl-copy supports one payload per invocation. */
export async function copyGrammarHtml(
  text: string,
  html: string,
  ownerScript = fileURLToPath(new URL("./grammar-clipboard.ts", import.meta.url)),
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [ownerScript], {
      detached: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Tempo limite ao copiar o texto formatado."));
    }, 5000);
    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("Não foi possível iniciar o processo Wayland para copiar o HTML."));
    });
    child.once("exit", () => {
      clearTimeout(timer);
      reject(new Error("Falha ao publicar o texto formatado no clipboard Wayland."));
    });
    child.stdout.once("data", (chunk: Buffer) => {
      if (!chunk.toString().includes("READY")) return;
      clearTimeout(timer);
      child.stdout.destroy();
      child.unref();
      resolve();
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({
      "text/html": Buffer.from(html).toString("base64"),
      "text/plain": Buffer.from(text).toString("base64"),
      "text/plain;charset=utf-8": Buffer.from(text).toString("base64"),
    }));
  });
}
