import { mergeWorkspaces } from "./merge.ts";
import { validateWorkspace, type TeamWorkspace } from "./teams.ts";
import type { SharedCache } from "./storage.ts";

const sameData = (a: TeamWorkspace, b: TeamWorkspace) =>
  JSON.stringify(a.teams) === JSON.stringify(b.teams);
const same = (a: TeamWorkspace, b: TeamWorkspace) => JSON.stringify(a) === JSON.stringify(b);
const activeHere = (remote: TeamWorkspace, local: TeamWorkspace): TeamWorkspace => ({
  ...remote,
  activeTeamId: remote.teams.some((team) => team.id === local.activeTeamId)
    ? local.activeTeamId
    : remote.activeTeamId,
});

type Options = {
  load: () => Promise<SharedCache | undefined>;
  save: (cache: SharedCache) => Promise<void>;
  fetch: typeof fetch;
  current: () => TeamWorkspace;
  paused: () => boolean;
  publish: (workspace: TeamWorkspace) => void;
  status: (status: string) => void;
  conflicts: (count: number) => void;
};

/** One browser tab's acknowledged server version and locally edited version. */
export class SharedSync {
  private workspace?: TeamWorkspace;
  private base?: TeamWorkspace;
  private writes = Promise.resolve();
  private busy = false;
  private stopped = false;
  private lastStored = "";
  private pendingWrites = 0;
  private options: Options;
  constructor(options: Options) {
    this.options = options;
  }

  async start() {
    const cache = await this.options.load();
    if (cache) {
      this.base = validateWorkspace(cache.base);
      this.workspace = validateWorkspace(cache.workspace);
      this.lastStored = JSON.stringify({ workspace: this.workspace, base: this.base });
    } else {
      const { workspace } = await this.read();
      this.base = workspace;
      this.workspace = workspace;
      await this.options.save({ workspace, base: workspace });
      this.lastStored = JSON.stringify({ workspace, base: workspace });
    }
    if (!this.stopped) this.options.publish(this.workspace);
  }
  stop() {
    this.stopped = true;
  }
  private persist() {
    const cache = structuredClone({ workspace: this.workspace!, base: this.base! });
    const snapshot = JSON.stringify(cache);
    if (!this.pendingWrites && snapshot === this.lastStored) return this.writes.catch(() => {});
    this.pendingWrites++;
    this.writes = this.writes.catch(() => {}).then(async () => {
      await this.options.save(cache);
      this.lastStored = snapshot;
    }).finally(() => { this.pendingWrites--; });
    return this.writes;
  }
  update(workspace: TeamWorkspace) {
    if (!this.workspace || same(workspace, this.workspace)) return;
    this.workspace = workspace;
    this.options.status("Saving");
    void this.persist().catch(() => this.options.status("Save failed"));
  }
  private capture() {
    this.update(this.options.current());
  }
  private async read() {
    const response = await this.options.fetch("/api/workspace", { cache: "no-store" });
    if (!response.ok) throw new Error(`Server returned ${response.status}`);
    const revision = response.headers.get("ETag");
    if (!revision) throw new Error("Server did not provide a revision");
    return { workspace: validateWorkspace(await response.json()), revision };
  }
  async sync() {
    if (this.busy || this.stopped || !this.workspace || !this.base) return;
    this.busy = true;
    try {
      this.capture();
      await this.persist();
      if (this.options.paused() || this.stopped) return;
      const remote = await this.read();
      if (this.options.paused() || this.stopped) return;
      this.capture();
      const local = this.workspace!;
      let merged: TeamWorkspace;
      if (sameData(local, this.base)) merged = activeHere(remote.workspace, local);
      else if (sameData(remote.workspace, this.base)) merged = local;
      else {
        const result = mergeWorkspaces(this.base, local, remote.workspace);
        merged = validateWorkspace(result.merged);
        if (result.conflicts.length) this.options.conflicts(result.conflicts.length);
      }
      this.base = remote.workspace;
      this.workspace = merged;
      if (!same(local, merged)) this.options.publish(merged);
      await this.persist();
      if (this.options.paused() || this.stopped) return;
      this.capture();
      if (!sameData(this.workspace!, this.base)) {
        const sent = this.workspace!;
        await this.writes;
        const response = await this.options.fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "If-Match": remote.revision },
          body: JSON.stringify(sent),
        });
        if (response.status === 412) return;
        if (!response.ok) throw new Error(`Server returned ${response.status}`);
        this.capture();
        this.base = sent;
        await this.persist();
      }
      if (!this.stopped) this.options.status(sameData(this.workspace!, this.base) ? "Saved to server" : "Saving");
    } catch (error) {
      console.error("Shared synchronization failed:", error);
      if (!this.stopped) this.options.status("Save failed");
    } finally {
      this.busy = false;
    }
  }
}
