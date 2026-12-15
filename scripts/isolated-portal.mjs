// Sobe o Portal num banco ISOLADO, só para testes: pasta de estado temporária, migrações do projeto e a massa de teste fictícia
// (tests/fixtures/panel-scope.ts). Não usa nem altera o banco local de sempre (.wrangler/state) nem o publicado.
// Ao parar, o servidor é encerrado (só o que este script iniciou) e a pasta temporária é apagada.
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureStatements } from "../tests/fixtures/panel-scope.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startIsolatedPortal({ port = 5199 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "portal-isolado-"));
  const state = join(dir, "estado");
  let child;
  const stop = async () => {
    try {
      if (child?.pid) {
        if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        else child.kill("SIGTERM");
      }
    } catch { /* já parou */ }
    // O Windows segura os arquivos por um instante depois que o processo cai: tenta de novo antes de desistir.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await sleep(700);
      try { rmSync(dir, { recursive: true, force: true }); return; } catch { /* ainda em uso */ }
    }
  };
  try {
    // 1. Um arquivo só com todas as migrações e a massa de teste.
    const migrations = readdirSync(join(root, "drizzle")).filter((name) => name.endsWith(".sql")).sort()
      .map((name) => readFileSync(join(root, "drizzle", name), "utf8").replaceAll("--> statement-breakpoint", ""));
    const fixtures = fixtureStatements((token) => createHash("sha256").update(token).digest("hex"), new Date().toISOString());
    writeFileSync(join(dir, "seed.sql"), [...migrations, ...fixtures].join("\n"));
    writeFileSync(join(dir, "wrangler.json"), JSON.stringify({ name: "teste-isolado", compatibility_date: "2026-05-15", d1_databases: [{ binding: "DB", database_name: "site-creator-d1", database_id: "00000000-0000-4000-8000-000000000000" }] }));
    execFileSync(process.execPath, ["--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", "--config", join(dir, "wrangler.json"), "--persist-to", state, "--file", join(dir, "seed.sql")], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });

    // 2. O servidor de desenvolvimento, em outra porta, apontando para a pasta de estado temporária.
    child = spawn(process.execPath, [join(root, "node_modules/vinext/dist/cli.js"), "dev", "--port", String(port)], { cwd: root, env: { ...process.env, PORTAL_ESTADO: state }, stdio: "ignore" });
    const base = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 240; attempt += 1) {
      try { if ((await fetch(`${base}/api/panel`, { redirect: "manual" })).status === 401) return { base, state, stop }; } catch { /* ainda subindo */ }
      await sleep(500);
    }
    throw new Error("O servidor de teste não respondeu a tempo.");
  } catch (error) {
    await stop();
    throw error;
  }
}
