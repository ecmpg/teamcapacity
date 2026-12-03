import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SharedSync } from "../src/shared-sync.ts";
import { createWorkspace, type TeamWorkspace } from "../src/teams.ts";
import type { SharedCache } from "../src/storage.ts";

const seed = JSON.parse(await readFile(new URL("./fixtures/sample-plan.json", import.meta.url), "utf8"));
const copy = <T>(value: T): T => structuredClone(value);

function setup() {
  let server = createWorkspace(seed);
  let revision = 1;
  let online = true;
  let beforePut: (() => void) | undefined;
  const fetcher: typeof fetch = async (_url, init) => {
    if (!online) throw new Error("Offline");
    if (init?.method === "PUT") {
      beforePut?.();
      beforePut = undefined;
      if (init.headers && new Headers(init.headers).get("If-Match") !== `"${revision}"`)
        return new Response(null, { status: 412 });
      server = JSON.parse(String(init.body));
      revision++;
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify(server), { headers: { ETag: `"${revision}"` } });
  };
  function client(saved?: SharedCache) {
    let cache = saved && copy(saved);
    let current = copy(server);
    let paused = false;
    let status = "";
    const sync = new SharedSync({
      load: async () => cache && copy(cache),
      save: async (value) => { cache = copy(value); },
      fetch: fetcher,
      current: () => current,
      paused: () => paused,
      publish: (value) => { current = copy(value); },
      status: (value) => { status = value; },
      conflicts: () => {},
    });
    return {
      sync,
      edit: (fn: (workspace: TeamWorkspace) => void) => {
        current = copy(current);
        fn(current);
        sync.update(current);
      },
      current: () => current,
      cache: () => cache!,
      status: () => status,
      pause: (value: boolean) => { paused = value; },
    };
  }
  return {
    client,
    server: () => server,
    offline: (value: boolean) => { online = !value; },
    race: (fn: () => void) => { beforePut = fn; },
    external: (fn: (workspace: TeamWorkspace) => void) => { server = copy(server); fn(server); revision++; },
  };
}

test("clients merge concurrent changes and receive each other's updates", async () => {
  const env = setup();
  const a = env.client(), b = env.client();
  await a.sync.start(); await b.sync.start();
  a.edit((w) => { w.teams[0].plan.people[0].notes = "A"; });
  b.edit((w) => { w.teams[0].plan.people[1].notes = "B"; });
  await a.sync.sync(); await b.sync.sync(); await a.sync.sync();
  assert.equal(env.server().teams[0].plan.people[0].notes, "A");
  assert.equal(env.server().teams[0].plan.people[1].notes, "B");
  assert.equal(a.current().teams[0].plan.people[1].notes, "B");
});

test("a stale write retries without losing edits, including edits made during the request", async () => {
  const env = setup();
  const a = env.client();
  await a.sync.start();
  a.edit((w) => { w.teams[0].plan.people[0].notes = "first"; });
  env.race(() => {
    a.edit((w) => { w.teams[0].plan.people[1].notes = "during request"; });
    env.external((w) => { w.teams[0].plan.people[2].notes = "remote"; });
  });
  await a.sync.sync(); await a.sync.sync(); await a.sync.sync();
  assert.deepEqual(env.server().teams[0].plan.people.slice(0, 3).map((p) => p.notes), ["first", "during request", "remote"]);
});

test("an edit made while a successful write is in flight is sent next", async () => {
  const env = setup();
  const a = env.client();
  await a.sync.start();
  a.edit((w) => { w.teams[0].plan.people[0].notes = "first"; });
  env.race(() => a.edit((w) => { w.teams[0].plan.people[1].notes = "later"; }));
  await a.sync.sync();
  assert.equal(a.status(), "Saving");
  await a.sync.sync();
  assert.equal(env.server().teams[0].plan.people[0].notes, "first");
  assert.equal(env.server().teams[0].plan.people[1].notes, "later");
  assert.equal(a.status(), "Saved to server");
});

test("offline changes survive reload and merge after reconnection", async () => {
  const env = setup();
  const a = env.client();
  await a.sync.start();
  env.offline(true);
  a.edit((w) => { w.teams[0].plan.people[0].notes = "offline"; });
  await a.sync.sync();
  assert.equal(a.status(), "Save failed");
  const restored = env.client(a.cache());
  await restored.sync.start();
  env.external((w) => { w.teams[0].plan.people[1].notes = "remote"; });
  env.offline(false);
  await restored.sync.sync();
  assert.equal(env.server().teams[0].plan.people[0].notes, "offline");
  assert.equal(env.server().teams[0].plan.people[1].notes, "remote");
});

test("same-record conflicts are set aside and updates wait while editing a dialog", async () => {
  const env = setup();
  const a = env.client();
  await a.sync.start();
  a.edit((w) => { w.teams[0].plan.people[0].notes = "mine"; });
  env.external((w) => { w.teams[0].plan.people[0].notes = "theirs"; });
  a.pause(true);
  await a.sync.sync();
  assert.equal(a.current().teams[0].plan.people[0].notes, "mine");
  a.pause(false);
  await a.sync.sync();
  assert.equal(env.server().teams[0].plan.people[0].notes, "mine");
  assert.equal(env.server().teams[0].plan.conflicts?.[0].data && (env.server().teams[0].plan.conflicts![0].data as { notes: string }).notes, "theirs");
});
