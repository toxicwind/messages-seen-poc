# messages-seen-poc — persisted messagesSeen counter POC

Proof-of-concept for a watcher bug: the health counter (`messagesSeen`) was
in-memory only (reset on every restart) while the seen-set persisted to a
state file — so after a restart, health under-reported distinct messages.

Fix (in `server.ts`): seed `messagesSeen` from
`max(persisted counter, seen-set size)` on boot (`loadState`), and persist
counter + seen-set atomically (tmp file + rename, `saveState`) on every new
message (`Watcher.ingest`). Duplicates never count.

Extracted 2026-12-14 from the `dedicated` pen into its own private repo
(`toxicwind/messages-seen-poc`), boundary-only `git init` in place — paths
unchanged. This README was authored at extraction from the code (the POC
tree had none).

## Run

```bash
bun run server.ts   # PORT env, default 25331; STATE_FILE env, default ./state.json
```

- `GET /health` → `{ok, messagesSeen, seenSize}`
- `POST /ingest {id}` → `{duplicate, messagesSeen}` (`id` required, else 400)

## Test

```bash
bun test server.test.ts
```

Four tests: counter survives restart (new `Watcher`, same state file);
legacy state with missing/lower counter seeds from seen-set size; counter
above seen size is preserved; missing/corrupt state starts at zero.

## Tree notes

`state.json` (`seen: [m1, m2, m3]`) and `boot{1,2,3}.log` are POC runtime
artifacts committed in the initial extraction snapshot, as found.
`HyperGladMackerel3-soul.md` is the spawning agent's soul file, kept as found.
