# TurboWarp Data Observer

<img src="assets/block-icon.svg" alt="" width="48" height="48">

English | [日本語](README.ja.md)

Observe structured data operations, count changes and inspect their history.

When the host supplies a thread execution port, each change starts its own matching hat script, even while the previous handler is waiting. On hosts with only `startHats`, the VM may skip a busy hat. When scripts can be enumerated, missed starts count as undelivered. The fallback skips ambiguous case-insensitive matches to avoid delivering to the wrong hat.

> **Where it works:** Add it from the extension library of Plus Editor, which also adds Structured Data and the other extensions it needs. Stock TurboWarp has no service port to connect extensions, so nothing can be observed there even with both loaded: `Data Observer API connected?` is false and `last observation error` returns `UNAVAILABLE`.

For the standalone bundle, add Structured Data to the same project and authorize both extensions to run unsandboxed. Start observing A, then parse `[1]` into A with Structured Data to record one write. The observer looks up the provider through Extension Loader’s v1 service port on demand. The standalone bundle refuses registration without unsandboxed permission. Operations report `UNAVAILABLE` without a provider. It releases subscriptions when it detects a provider change or is disposed.

The standalone observer checks Structured Data ownership before draining notifications on each VM step. On replacement it disconnects from the previous source and discards pending changes. Start a new observation for the replacement. If Events changes while a condition is pending, the observer drops the stale delivery, increments the undelivered count and releases its binding. Bind again to notify the replacement service. Observed counts and history survive an Events change.

## Example

Binary search for 9 and then 0 in `[1,3,5,7,9]`. Record one comparison per midpoint read. The two searches total 5 reads, 5 comparisons and 0 writes.

Start observing A with history, then set A to `[3,2,1]` with Structured Data. Record a comparison for each pair in bubble sort and call its swap block once per exchange. Without early exit the result has **3 comparisons and 3 swaps**. Starting with `[1,2,3]` gives **3 comparisons and 0 swaps**. Stop the observation to inspect the totals. Clear removes the record.

- A scope includes the original target ID, optional clone ID, and exact data name. An observation can start before a binding exists. An existing initial value becomes a snapshot without incrementing write counts. Failed operations increment only the failure count.
- Counts mode stores zero frames. History uses one-based indices from the oldest retained frame. The default budgets are 1,000 frames and 2 MiB per history, 16 MiB of reserved history per VM observer and 32 sessions. JSON null reports `null`; a deleted value reports an empty string and `NO_VALUE`. Error state is local to each thread.
- A successful revision change queues a detached update for the next VM step. Changes have a sequence number, operation, path, revisions, and available before/after values. The notification queue is bounded (64 entries, 2 MiB by default per session). Inspect missed deliveries and condition errors separately from dropped history. A host can override limits via the fourth argument to `createScratchObserver`.
- The **when A changes** hat and `onChange` work independently of optional event bindings. Use the conditional notification block to call a Named Functions predicate on the change, and send to the selected symbol only for true. Identical bindings are deduplicated. Unbinding cancels pending predicates.
- All-stop, the next flag and project reload clear sessions. Copy wanted results to project variables before stopping. The observer never stores history in the project.

## Build and test

Use Node.js 26 and pnpm 12.31.0. The build produces the standalone extension, its manifest, and the typed ESM entry in `lib-module/`.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
```

To prepare local ZIP and npm archives, run `pnpm run release:archive` and `npm pack --ignore-scripts`. The `pnpm check` command verifies standalone permissions, explicit ESM registration and distribution parity. The release workflow expects a tag matching `v` followed by the package version.

## Host integration

The standalone bundle asks the Loader service port for `kubohiroyastructureddata` via `getById`. Only older v1 ports without this method need the VM’s `_loadedExtensions` map to locate the unsandboxed service. A failed ownership check stops the lookup. Add Events for event notifications and Named Functions for predicates as needed.

Loading a project also fires `RUNTIME_DISPOSED`, which resets observations and keeps the adapter available. Call `api.dispose()` when the host disconnects it.

Use the Structured Data extension instance already bound to the same VM. Tested with Algorithm Trace 0.2.0, Structured Data 0.19.0 and Named Data 0.10.1. The provider's public `observe` method feeds a private `TraceSession`. The adapter queries Named Data candidates when available.

Structured Data 0.19.0's `data/v1` port supports direct reads and writes. Direct writes bypass `observe` and generate no operation counts or notifications. On the next observed read, a revision gap triggers a fresh snapshot via `data/v1.read`. A subsequent write omits the previous value if its revision was missed. Named Functions 0.29.1 predicates use `resolve` and `call`. When available, `callResult` receives the abort signal directly. Unbinding discards late results and stops the predicate's own thread on supported VMs.

To exercise concurrent hats with the VM after building, set `SCRATCH_VM_PATH` to the Scratch VM source directory, `LOADER_DIR` to Extension Loader’s `dist/scratch-vm` directory and `EVENTS_VM_HOST` to the absolute path of `tests/host.mjs` in a TurboWarp Events checkout. Run `node tests/observer.vm.mjs`. This test uses the VM fixture only. It checks both compiler settings, the original and a clone, a full notification queue, history eviction, a direct write followed by snapshot recovery, and stopping.

```ts
import * as trace from '@kubohiroya/turbowarp-algorithm-trace';
import {createExtension, createScratchObserver, type Runtime, type ScratchApi,
  type StructuredSource} from '@kubohiroya/turbowarp-data-observer';

export function register(scratch: ScratchApi, runtime: Runtime, data: StructuredSource) {
  const api = createScratchObserver(trace, runtime, data);
  scratch.extensions.register(createExtension(scratch, api));
  return () => api.dispose();
}
```

For a custom host use `createObserver(trace, source, limits)` with the [source contract](src/api.ts). The VM adapter discovers the optional Events `events/v1` and Named Functions `function-calls/v1` ports at runtime. The development ID and block opcodes are provisional. The observer and parallel hats were tested with the VM compiler both enabled and disabled. Write and comparison counts were verified after SB3 reloads and in offline HTML with a local Plus Editor build. Roll back by disposing the observer and restoring the earlier pinned version.

## Tracking

[#442](https://github.com/kubohiroya/turbowarp-plus-packages/issues/442) · [#431](https://github.com/kubohiroya/turbowarp-plus-packages/issues/431) · [#454](https://github.com/kubohiroya/turbowarp-plus-packages/issues/454) · [#461](https://github.com/kubohiroya/turbowarp-plus-packages/issues/461) · [#447](https://github.com/kubohiroya/turbowarp-plus-packages/issues/447)

Build tooling adapted from [turbowarp-extension-template 0.13.5](https://github.com/kubohiroya/turbowarp-extension-template/tree/57bc0de6de4babb5211cc14da9110bed00e1c2a5). [MPL-2.0](LICENSE).
