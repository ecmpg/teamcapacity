import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

test("the built server starts without TypeScript support and persists valid workspaces", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "teamcapacity-server-"));
  const dataFile = join(dir, "workspace.json");
  const args = Number(process.versions.node.split(".")[0]) >= 22
    ? ["--no-experimental-strip-types", "server.mjs"]
    : ["server.mjs"];
  const child = spawn(process.execPath, args, {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0", DATA_FILE: dataFile },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = once(child, "exit");
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => { errors += chunk; });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
    await unlink(dataFile).catch((error) => { if (error.code !== "ENOENT") throw error; });
    await rmdir(dir);
  });

  let timer;
  const port = await Promise.race([
    new Promise((resolve) => {
      let output = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        output += chunk;
        const match = output.match(/listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) resolve(Number(match[1]));
      });
    }),
    exited.then(() => { throw new Error(`Server exited during startup: ${errors}`); }),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Server startup timed out: ${errors}`)), 10000);
    }),
  ]).finally(() => clearTimeout(timer));

  const url = `http://127.0.0.1:${port}/api/workspace`;
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const revision = response.headers.get("etag");
  const workspace = await response.json();
  workspace.teams[0].name = "Shared team";
  const saved = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": revision },
    body: JSON.stringify(workspace),
  });
  assert.equal(saved.status, 204);
  assert.equal((await (await fetch(url)).json()).teams[0].name, "Shared team");
});
