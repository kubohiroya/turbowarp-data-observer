import {invoke} from './function-call.js';
import {failure, type Change, type DataObserver, type Emitter, type Limits,
  type Scope, type Sink, type TraceEngine} from './api.js';
import {extensionConfig} from './config.js';
import {createObserver} from './sessions.js';

export type Target = {
  id: string;
  isOriginal?: boolean;
  sprite?: {clones: readonly Target[]};
  blocks?: {
    getScripts(): readonly string[];
    getBlock(id: string): {opcode: string; fields?: {NAME?: {value: unknown}}} | undefined;
  };
};
export type Runtime = {
  targets: readonly Target[];
  _stopThread?(thread: object): void;
  getEditingTarget?(): Target | undefined;
  getThreadExecutionPort?(): {startScript(id: string, target: Target): object} | undefined;
  startHats?(opcode: string, matchFields: {NAME: string}, target: Target): readonly object[];
  on(event: string, listener: (target?: Target) => void): unknown;
  off?(event: string, listener: (target?: Target) => void): unknown;
  removeListener?(event: string, listener: (target?: Target) => void): unknown;
};
interface Candidate {
  reference: {namespace: string; kind: string; scope: string; name: string};
  observable: boolean;
}
export interface StructuredSource {
  observe(target: object, scope: {targetId: string; cloneId?: string}, sink: Sink): () => void;
  listObservationCandidates?(target: object): readonly Candidate[];
}
interface Registry {
  listObservationCandidates?(mode: 'target', context: {target: object}): readonly Candidate[];
}
const dataKey = Symbol.for('@kubohiroya/turbowarp-structured-data/data/v1');
const registryKey = Symbol.for('@kubohiroya/turbowarp-named-data/registry');
const eventsKey = Symbol.for('@kubohiroya/turbowarp-events/events/v1');

export function scopeFor(target: Target, name: string): Scope {
  return target.isOriginal === false
    ? {targetId: target.sprite?.clones[0]?.id ?? '', cloneId: target.id, name: name.trim()}
    : {targetId: target.id, name: name.trim()};
}

/** Use an independent trace per name. The host owns the provider and the editor panel. */
export function createScratchObserver(engine: TraceEngine, runtime: Runtime, structured: StructuredSource, limits?: Limits): DataObserver {
  const scheduled = new Set<() => void>();
  let contexts = new WeakMap<object, Change>();
  function find(scope: Scope) {
    const target = runtime.targets.find(t => t.id === (scope.cloneId ?? scope.targetId));
    if (!target) return;
    const actual = scopeFor(target, scope.name);
    if (actual.targetId === scope.targetId && actual.cloneId === scope.cloneId) return target;
  }
  function candidates(target: Target) {
    const registry: Registry | undefined = Reflect.get(runtime, registryKey);
    return (registry?.listObservationCandidates?.('target', {target}) ??
      structured.listObservationCandidates?.(target) ?? []).filter(c => c.reference.namespace === 'structured' &&
      c.reference.kind === 'structured' && c.reference.scope === 'target');
  }
  const api = createObserver(engine, {
    observe(scope, sink) {
      const target = find(scope);
      if (!target) return;
      const known = candidates(target).find(c => c.reference.name === scope.name);
      if (known && !known.observable) return;
      // data/v1 writes bypass observe(). On the next read, recover the new revision as a snapshot.
      let revision: string | undefined;
      return structured.observe(target, scope, {
        hasSubscribers: name => sink.hasSubscribers(name),
        emit(header, detail) {
          if (!sink.hasSubscribers(header)) return;
          const record = detail();
          const next = record.afterRevision;
          if (!record.error && next !== undefined && next !== revision && next === record.beforeRevision) {
            const port: {read(target: Target, name: string): unknown} | undefined = Reflect.get(runtime, dataKey);
            if (port?.read) {
              try {
                const value = structuredClone(port.read(target, scope.name));
                sink.emit({...header, op: 'snapshot', path: '$'}, () => ({afterRevision: next, diff: {value}}));
              } catch {
                // Preserve the observed operation and retry on the next read.
                sink.emit(header, () => record);
                return;
              }
            }
          }
          if (!record.error) revision = next;
          sink.emit(header, () => record);
        }
      });
    },
    schedule(fn) { scheduled.add(fn); },
    events(scope) {
      const target = find(scope);
      const port: {forTarget(t: Target): Emitter} | undefined = Reflect.get(runtime, eventsKey);
      if (!target || !port) return;
      const emitter = port.forTarget(target);
      return {
        isCurrent: () => Reflect.get(runtime, eventsKey) === port && find(scope) === target,
        bind: (key, event) => emitter.bind(key, event),
        tryEmit: (key, data) => emitter.tryEmit(key, data)
      };
    },
    async evaluate(scope, fn, change, signal) {
      const target = find(scope);
      if (!target) return failure('UNAVAILABLE');
      const result = await invoke(runtime, fn, [change], target.id, signal);
      return find(scope) === target ? result : failure('CANCELLED');
    },
    changed(change, missed) {
      const target = find(change);
      if (!target) return;
      const opcode = extensionConfig.id + '_whenChanged';
      const engine = runtime.getThreadExecutionPort?.();
      const matching: string[] = [];
      let ambiguous = false;
      if (target.blocks) {
        for (const id of target.blocks.getScripts()) {
          const block = target.blocks.getBlock(id);
          if (block?.opcode !== opcode) continue;
          const name = block.fields?.NAME?.value;
          if (name === change.name) matching.push(id);
          // Scratch startHats compares upper-case strings, unlike Structured Data.
          else if (typeof name === 'string' && name.toUpperCase() === change.name.toUpperCase()) ambiguous = true;
        }
        if (!matching.length) return;
        if (engine) {
          for (const id of matching) {
            try { contexts.set(engine.startScript(id, target), change); }
            catch { missed?.(); }
          }
          return;
        }
      }
      // A busy hat can be skipped. Never start a differently cased hat by mistake.
      const threads = ambiguous ? [] : runtime.startHats?.(opcode, {NAME: change.name}, target) ?? [];
      for (const thread of threads) contexts.set(thread, change);
      for (let i = threads.length; i < matching.length; i++) missed?.();
    }
  }, limits);
  function reset() {
    scheduled.clear();
    contexts = new WeakMap();
    api.reset();
  }
  function step() {
    const batch = [...scheduled];
    scheduled.clear();
    for (const fn of batch) fn();
  }
  function remove(target?: Target) { if (target) api.removeTarget(target.id); }
  const handlers = [
    ['PROJECT_STOP_ALL', reset], ['PROJECT_START', reset], ['PROJECT_LOADED', reset],
    // VM.loadProject also disposes the runtime. Only the owner tears down this adapter.
    ['BEFORE_EXECUTE', step], ['targetWasRemoved', remove], ['RUNTIME_DISPOSED', reset]
  ] as const;
  for (const [event, fn] of handlers) runtime.on(event, fn);
  function dispose() {
    for (const [event, fn] of handlers) (runtime.off ?? runtime.removeListener)?.call(runtime, event, fn);
    reset();
    api.dispose();
  }
  return {
    ...api, reset, dispose,
    changeFor(thread) {
      const change = contexts.get(thread);
      return change && structuredClone(change);
    },
    names() {
      const target = runtime.getEditingTarget?.();
      return target ? candidates(target).filter(c => c.observable).map(c => c.reference.name) : [];
    }
  };
}
