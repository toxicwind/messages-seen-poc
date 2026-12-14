// messagesSeen persistence POC
// Bug: health counter was in-memory only (reset per restart) while the
// watcher seen-set persisted to a state file.
// Fix: seed messagesSeen from max(persisted counter, seen-set size) on boot
// and persist counter+seen atomically on every new message.
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface State { seen: string[]; messagesSeen: number; }

export function loadState(path: string): State {
  if (!existsSync(path)) return { seen: [], messagesSeen: 0 };
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<State>;
    const seen = Array.isArray(raw.seen) ? [...new Set(raw.seen.map(String))] : [];
    const stored = Number.isFinite(raw.messagesSeen) ? Math.max(0, Math.floor(raw.messagesSeen as number)) : 0;
    // Seed from seen-set size: never report fewer than distinct persisted ids.
    return { seen, messagesSeen: Math.max(stored, seen.length) };
  } catch { return { seen: [], messagesSeen: 0 }; }
}

export function saveState(path: string, s: State): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(s));
  renameSync(tmp, path); // atomic on same filesystem
}

export class Watcher {
  seen = new Set<string>();
  messagesSeen = 0;
  constructor(private path: string) {
    const s = loadState(path);
    this.seen = new Set(s.seen);
    this.messagesSeen = s.messagesSeen;
  }
  ingest(id: string): { duplicate: boolean; messagesSeen: number } {
    if (this.seen.has(id)) return { duplicate: true, messagesSeen: this.messagesSeen };
    this.seen.add(id);
    this.messagesSeen++;
    saveState(this.path, { seen: [...this.seen], messagesSeen: this.messagesSeen });
    return { duplicate: false, messagesSeen: this.messagesSeen };
  }
  health() { return { ok: true, messagesSeen: this.messagesSeen, seenSize: this.seen.size }; }
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 25331);
  const statePath = process.env.STATE_FILE ?? `${import.meta.dir}/state.json`;
  const w = new Watcher(statePath);
  Bun.serve({
    port,
    async fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === "/health") return Response.json(w.health());
      if (u.pathname === "/ingest" && req.method === "POST") {
        const body = await req.json().catch(() => ({}));
        if (typeof body.id !== "string" || !body.id) return Response.json({ error: "id required" }, { status: 400 });
        return Response.json(w.ingest(body.id));
      }
      return Response.json({ error: "not found" }, { status: 404 });
    },
  });
  console.log(`messages-seen-poc listening :${port} messagesSeen=${w.messagesSeen} seenSize=${w.seen.size}`);
}
