import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { readFile, mkdir, open, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createWorkspace, validateWorkspace } from "./dist/teams.mjs";

const dataFile = resolve(process.env.DATA_FILE || "data/workspace.json");
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const limit = 64 * 1024 * 1024;
const seed = JSON.parse(await readFile(new URL("./src/seed.json", import.meta.url), "utf8"));
const html = (await readFile(new URL("./dist/index.html", import.meta.url), "utf8"))
  .replace("<head>", '<head><script>window.__TEAM_CAPACITY_SHARED__=true</script>');
await mkdir(dirname(dataFile), { recursive: true });
try {
  const file = await open(dataFile, "wx", 0o600);
  try {
    await file.writeFile(JSON.stringify(createWorkspace(seed, "Northfield (demo)"), null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}

const etag = (text) => `"${createHash("sha256").update(text).digest("hex")}"`;
let queue = Promise.resolve();
function locked(fn) {
  const result = queue.then(fn);
  queue = result.catch(() => {});
  return result;
}
async function writeAtomic(text) {
  const temp = `${dataFile}.${randomUUID()}.tmp`;
  try {
    const file = await open(temp, "wx", 0o600);
    try {
      await file.writeFile(text);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, dataFile);
  } finally {
    await unlink(temp).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
function respond(res, status, body, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}
const server = createServer(async (req, res) => {
  try {
    if (req.url === "/" && req.method === "GET") {
      return respond(res, 200, html, { "Content-Type": "text/html; charset=utf-8" });
    }
    if (req.url !== "/api/workspace") return respond(res, 404, "Not found");
    if (req.method === "GET") {
      const text = await locked(() => readFile(dataFile, "utf8"));
      return respond(res, 200, text, { "Content-Type": "application/json", ETag: etag(text) });
    }
    if (req.method !== "PUT") return respond(res, 405, "Method not allowed", { Allow: "GET, PUT" });
    // A reverse proxy must preserve Host. Reject cross-origin browser writes.
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return respond(res, 403, "Origin not allowed");
    if (!req.headers["if-match"]) return respond(res, 428, "If-Match required");
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) return respond(res, 415, "JSON required");
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) return respond(res, 413, "Workspace too large");
      chunks.push(chunk);
    }
    let workspace;
    try {
      workspace = validateWorkspace(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch (error) {
      return respond(res, 400, `Invalid workspace: ${error.message}`);
    }
    const result = await locked(async () => {
      const current = await readFile(dataFile, "utf8");
      if (etag(current) !== req.headers["if-match"]) return undefined;
      const text = JSON.stringify(workspace, null, 2);
      await writeAtomic(text);
      return etag(text);
    });
    if (!result) return respond(res, 412, "Workspace changed");
    return respond(res, 204, "", { ETag: result });
  } catch (error) {
    console.error("Request failed:", error);
    if (!res.headersSent) respond(res, 500, "Server error");
    else res.destroy();
  }
});
server.listen(port, host, () => console.log(`Team capacity listening on http://${host}:${server.address().port}`));
