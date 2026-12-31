import * as trace from '@kubohiroya/turbowarp-algorithm-trace';
import {createExtension as structuredData} from '@kubohiroya/turbowarp-structured-data/bundle-module';
import {installNamedDataRegistry} from '@kubohiroya/turbowarp-named-data/composition';
import {EventEmitter} from 'node:events';
import {describe, expect, it, vi} from 'vitest';
import {createObserver, createScratchObserver, type Change, type Result, type Sink} from '../src/bundle-module.js';

const unwrap = <T>(result: Result<T>): T => {
  if (!result.ok) throw Error(result.code);
  return result.value;
};
const scope = {targetId: 'original', name: 'A'};
const header = {...scope, path: '$', threadId: '1'};
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('observer', () => {
  it('uses the released Structured Data and Named Data APIs with the released trace engine', async () => {
    const target = {id: scope.targetId};
    const thread = {};
    const runtime = Object.assign(new EventEmitter(), {targets: [target], getEditingTarget: () => target,
      startHats: vi.fn(() => [thread])});
    installNamedDataRegistry(runtime);
    const scratch = {
      vm: {runtime}, extensions: {unsandboxed: true, register: vi.fn()},
      BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat', LOOP: 'loop'},
      ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
      Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
      translate: (text: string | {default: string}) => typeof text === 'string' ? text : text.default
    };
    const util = {target, thread: {}, stackFrame: {}, startBranch: vi.fn()};
    vi.stubGlobal('NAMED_DATA_REGISTRY_MVP', true);
    const data = structuredData(scratch);
    vi.unstubAllGlobals();
    const api = createScratchObserver(trace, runtime, data);
    data.parseJson({NAME: 'A', TEXT: '[3,2,1]'}, util);
    expect(api.names?.()).toContain('A');
    unwrap(api.start(scope, 'history'));
    expect(unwrap(api.frame(scope, 1)).value).toEqual([3, 2, 1]);
    expect(unwrap(api.stats(scope)).counts.write).toBe(0);
    const changes: Change[] = [];
    api.onChange(scope, change => changes.push(change));
    data.parseJson({NAME: 'A', TEXT: 'null'}, util);
    expect(unwrap(api.stats(scope)).counts.write).toBe(1);
    expect(changes).toEqual([]);
    runtime.emit('BEFORE_EXECUTE');
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({before: [3, 2, 1], after: null});
    expect(api.changeFor?.(thread)).toEqual(changes[0]);
    expect(runtime.startHats).toHaveBeenCalledWith('kubohiroyadataobserver_whenChanged', {NAME: 'A'}, target);
    runtime.emit('PROJECT_STOP_ALL');
    expect(api.stats(scope)).toMatchObject({code: 'NOT_FOUND'});
    expect(api.changeFor?.(thread)).toBeUndefined();
    api.dispose();
    expect(runtime.listenerCount('BEFORE_EXECUTE')).toBe(0);
    await data.dispose();
  });

  it('counts without storing history and never resets another observer', () => {
    let sink: Sink;
    const release = vi.fn();
    const api = createObserver(trace, {observe(_, s) { sink = s; return release; }});
    unwrap(api.start(scope));
    expect(api.start(scope)).toMatchObject({code: 'ALREADY_ACTIVE'});
    for (let i = 0; i < 3; i++) {
      unwrap(api.compare(scope));
      sink!.emit({...header, op: 'swap'}, () => ({}));
    }
    sink!.emit({...header, op: 'write'}, () => ({error: {code: 'FAIL'}}));
    expect(unwrap(api.stats(scope))).toMatchObject({
      retained: 0, dropped: 0, lastSequence: 7, counts: {swap: 3, compare: 3, failed: 1, read: 0, write: 0}
    });
    expect(api.frame(scope, 1)).toMatchObject({code: 'NO_HISTORY'});
    unwrap(api.stop(scope));
    expect(release).toHaveBeenCalledOnce();
    expect(unwrap(api.stats(scope)).active).toBe(false);
    unwrap(api.start(scope));
    expect(unwrap(api.stats(scope)).counts.swap).toBe(0);
    api.dispose();
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('drops old frames, preserves counts and history snapshots, and separates clones', () => {
    let sink: Sink;
    const api = createObserver(trace, {observe(_, s) { sink = s; return () => {}; }}, {
      frames: 2, bytes: 2000, totalBytes: 2000, sessions: 2
    });
    const clone = {...scope, cloneId: 'c'};
    unwrap(api.start(scope, 'history'));
    sink!.emit({...header, op: 'write'}, () => ({afterRevision: '1', diff: {value: [1]}}));
    sink!.emit({...header, op: 'read'}, () => ({}));
    unwrap(api.compare(scope));
    expect(unwrap(api.stats(scope))).toMatchObject({retained: 2, dropped: 1, lastSequence: 3});
    const read = unwrap(api.frame(scope, 1));
    expect(read.value).toEqual([1]);
    (read.value as number[])[0] = 5;
    expect(unwrap(api.frame(scope, 2)).value).toEqual([1]);
    expect(api.frame(scope, 3)).toMatchObject({code: 'OUT_OF_RANGE'});
    expect(api.start(clone, 'history')).toMatchObject({code: 'LIMIT'});
    unwrap(api.start(clone));
    expect(unwrap(api.stats(clone)).counts.read).toBe(0);
    api.removeTarget('c');
    expect(api.stats(clone)).toMatchObject({code: 'NOT_FOUND'});
    expect(unwrap(api.stats(scope)).counts.read).toBe(1);
  });

  it('ignores stale conditions, suppresses unchanged revisions and counts missed deliveries separately', async () => {
    let sink: Sink;
    const unbind = vi.fn();
    const emit = vi.fn(() => ({accepted: 1, full: 1, unavailable: 0}));
    let resolve!: (result: Result<unknown>) => void;
    const api = createObserver(trace, {
      observe(_, s) { sink = s; return () => {}; },
      events: () => ({bind: () => ({ok: true, value: unbind}), tryEmit: emit}),
      evaluate: () => new Promise(done => { resolve = done; })
    }, {pending: 1});
    unwrap(api.start(scope));
    const release = unwrap(api.bindChange(scope, 'update', 'check'));
    const listener = vi.fn();
    api.onChange(scope, listener);
    const change = (rev: string) => sink.emit({...header, op: 'write'}, () => ({
      beforeRevision: '0', afterRevision: rev, diff: {value: Number(rev)}
    }));
    change('0');
    change('1');
    change('2');
    await tick();
    expect(listener).toHaveBeenCalledTimes(1);
    release();
    resolve({ok: true, value: true});
    await tick();
    expect(emit).not.toHaveBeenCalled();
    unwrap(api.bindChange(scope, 'update'));
    change('3');
    await tick();
    expect(emit).toHaveBeenCalledOnce();
    expect(unwrap(api.notificationStats(scope))).toEqual({undelivered: 2, conditionErrors: 0});
    expect(unwrap(api.stats(scope)).dropped).toBe(0);
    api.clear(scope);
    expect(unbind).toHaveBeenCalledTimes(2);
  });
});

describe('real project operations', () => {
  it.each([[[3, 2, 1], 3], [[1, 2, 3], 0]] as const)('counts bubble sort swaps for %j', async (initial, swaps) => {
    const target = {id: scope.targetId};
    const runtime = Object.assign(new EventEmitter(), {targets: [target]});
    const scratch = {
      vm: {runtime}, extensions: {unsandboxed: true, register: vi.fn()},
      BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat', LOOP: 'loop'},
      ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
      Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
      translate: (text: string | {default: string}) => typeof text === 'string' ? text : text.default
    };
    const data = structuredData(scratch);
    const util = {thread: {}, target, stackFrame: {}, startBranch: vi.fn()};
    const api = createScratchObserver(trace, runtime, data);
    const panel = new trace.TraceSession('panel');
    const panelEvent = vi.fn();
    panel.subscribe(scope, panelEvent);
    const disconnect = data.observe(target, scope, panel);
    unwrap(api.start(scope));
    data.parseJson({NAME: 'A', TEXT: JSON.stringify(initial)}, util);
    const rows = [...initial];
    for (let end = rows.length - 1; end > 0; end--) {
      for (let i = 0; i < end; i++) {
        unwrap(api.compare(scope));
        if (rows[i]! <= rows[i+1]!) continue;
        data.swapItems({NAME: 'A', PATH: '$', A: i, B: i+1}, util);
        [rows[i], rows[i+1]] = [rows[i+1]!, rows[i]!];
      }
    }
    expect(unwrap(api.stats(scope)).counts).toMatchObject({compare: 3, swap: swaps, read: 0, write: 1});
    unwrap(api.stop(scope));
    const before = panelEvent.mock.calls.length;
    expect(JSON.parse(data.getJsonAtPath({NAME: 'A', PATH: '$'}, util))).toEqual([1, 2, 3]);
    expect(panelEvent).toHaveBeenCalledTimes(before + 1);
    expect(unwrap(api.stats(scope)).counts.read).toBe(0);
    disconnect();
    api.dispose();
    await data.dispose();
  });

  it('does not duplicate notifications on rebind and isolates predicate failures', async () => {
    let sink: Sink;
    const emit = vi.fn(() => ({accepted: 1, full: 0, unavailable: 0}));
    const bind = vi.fn(() => ({ok: true as const, value: vi.fn()}));
    const api = createObserver(trace, {
      observe(_, s) { sink = s; return () => {}; },
      events: () => ({bind, tryEmit: emit}),
      evaluate: async () => ({ok: false, code: 'CANCELLED'})
    });
    unwrap(api.start(scope));
    unwrap(api.bindChange(scope, 'A'));
    unwrap(api.bindChange(scope, 'A'));
    unwrap(api.bindChange(scope, 'B', 'condition'));
    sink!.emit({...header, op: 'delete'}, () => ({beforeRevision: '1', diff: {deleted: true}}));
    await tick();
    expect(bind).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenCalledOnce();
    expect(unwrap(api.notificationStats(scope)).conditionErrors).toBe(1);
  });
});

it('retains counting when the byte budget cannot hold even one frame', () => {
  let sink: Sink;
  const api = createObserver(trace, {observe(_, s) { sink = s; return () => {}; }}, {bytes: 16});
  unwrap(api.start(scope, 'history'));
  for (let i = 0; i < 3; i++) sink!.emit({...header, op: 'read'}, () => ({}));
  expect(unwrap(api.stats(scope))).toMatchObject({retained: 0, dropped: 3, lastSequence: 3, counts: {read: 3, write: 0}});
  expect(api.frame(scope, 1)).toMatchObject({code: 'OUT_OF_RANGE'});
});

it('uses the installed event and function ports with the clone that authored the change', async () => {
  const original = {id: 'sprite'};
  const clone = {id: 'c', isOriginal: false, sprite: {clones: [original]}};
  const instance = {targetId: original.id, cloneId: clone.id, name: 'A'};
  const emitter = {
    bind: vi.fn(() => ({ok: true, value: vi.fn()})),
    tryEmit: vi.fn(() => ({accepted: 1, full: 0, unavailable: 0}))
  };
  const functions = {callResult: vi.fn(async () => ({ok: true, value: true}))};
  const events = {forTarget: vi.fn(() => emitter)};
  const runtime = Object.assign(new EventEmitter(), {
    targets: [original, clone],
    [Symbol.for('@kubohiroya/turbowarp-events/events/v1')]: events,
    [Symbol.for('@kubohiroya/turbowarp-named-functions/function-calls/v1')]: functions
  });
  let sink: Sink;
  const dispose = vi.fn();
  const api = createScratchObserver(trace, runtime, {observe(target, _, s) {
    expect(target).toBe(clone);
    sink = s;
    return dispose;
  }});
  unwrap(api.start(instance));
  unwrap(api.bindChange(instance, 'E', 'P'));
  sink!.emit({...header, ...instance, op: 'write'}, () => ({afterRevision: '1', diff: {value: [3]}}));
  runtime.emit('BEFORE_EXECUTE');
  await tick();
  expect(events.forTarget).toHaveBeenCalledWith(clone);
  expect(functions.callResult).toHaveBeenCalledWith('P', [expect.objectContaining({after: [3]})], 'c', expect.anything());
  expect(emitter.tryEmit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({cloneId: 'c', after: [3]}));
  runtime.emit('targetWasRemoved', clone);
  expect(dispose).toHaveBeenCalledOnce();
  expect(api.stats(instance)).toMatchObject({code: 'NOT_FOUND'});
  api.dispose();
});

it('starts an independent matching hat per change even while a previous script is waiting', () => {
  const target = {
    id: scope.targetId,
    blocks: {
      getScripts: () => ['A', 'a', 'other'],
      getBlock: (id: string) => ({
        opcode: id === 'other' ? 'event_whenflagclicked' : 'kubohiroyadataobserver_whenChanged',
        fields: {NAME: {value: id === 'a' ? id : 'A'}}
      })
    }
  };
  const startScript = vi.fn(() => ({}));
  const runtime = Object.assign(new EventEmitter(), {targets: [target], startHats: vi.fn(),
    getThreadExecutionPort: () => ({startScript})});
  let sink: Sink;
  const api = createScratchObserver(trace, runtime, {observe(_, __, s) { sink = s; return () => {}; }});
  unwrap(api.start(scope));
  for (const value of [1, 2]) {
    sink!.emit({...header, op: 'write'}, () => ({afterRevision: String(value), diff: {value}}));
  }
  runtime.emit('BEFORE_EXECUTE');
  expect(startScript.mock.calls).toEqual([['A', target], ['A', target]]);
  expect(startScript.mock.results.map(r => api.changeFor?.(r.value)?.after)).toEqual([1, 2]);
  expect(runtime.startHats).not.toHaveBeenCalled();
  api.dispose();
});

it('uses public function calls for conditional events, aborts promptly and ignores stale predicates', async () => {
  const target = {id: scope.targetId};
  const thread = {};
  const tryEmit = vi.fn(() => ({accepted: 1, unavailable: 0, full: 0}));
  const emitter = {bind: () => ({ok: true, value: () => {}}), tryEmit};
  let settle!: (value: boolean) => void;
  const calls = {
    resolve: (name: string) => name !== 'missing' ? {} : undefined,
    call: vi.fn(async (name: string, args: Change[], id: string, options: {onThread(t: object): void}) => {
      if (name === 'fail') throw Error('invalid');
      if (name === 'wait') {
        options.onThread(thread);
        return new Promise<boolean>(resolve => { settle = resolve; });
      }
      return id === scope.targetId && args[0]!.after === 4;
    })
  };
  const runtime = Object.assign(new EventEmitter(), {targets: [target], _stopThread: vi.fn(),
    [Symbol.for('@kubohiroya/turbowarp-events/events/v1')]: {forTarget: () => emitter},
    [Symbol.for('@kubohiroya/turbowarp-named-functions/function-calls/v1')]: calls});
  let sink: Sink;
  const api = createScratchObserver(trace, runtime, {observe(_, __, s) { sink = s; return () => {}; }});
  unwrap(api.start(scope));
  const emit = (n: number) => {
    sink.emit({...header, op: 'write'}, () => ({afterRevision: String(n), diff: {value: n}}));
    runtime.emit('BEFORE_EXECUTE');
  };
  const cancel = unwrap(api.bindChange(scope, 'E', 'wait'));
  emit(1);
  cancel();
  expect(runtime._stopThread).toHaveBeenCalledExactlyOnceWith(thread);
  for (const fn of ['missing', 'fail', 'accept']) unwrap(api.bindChange(scope, 'E', fn));
  emit(2);
  emit(4);
  await tick();
  expect(tryEmit).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({after: 4}));
  expect(unwrap(api.notificationStats(scope)).conditionErrors).toBe(4);
  settle(true);
  await tick();
  expect(tryEmit).toHaveBeenCalledTimes(1);
  api.dispose();
});

it('recovers an unobserved data/v1 revision at the next read without a false mutation', () => {
  const target = {id: scope.targetId};
  const value = {n: 2};
  const read = vi.fn(() => value);
  const runtime = Object.assign(new EventEmitter(), {targets: [target],
    [Symbol.for('@kubohiroya/turbowarp-structured-data/data/v1')]: {read}});
  let sink: Sink;
  const api = createScratchObserver(trace, runtime, {observe(_, __, s) { sink = s; return () => {}; }});
  unwrap(api.start(scope, 'history'));
  const changed = vi.fn();
  api.onChange(scope, changed);
  sink!.emit({...header, op: 'snapshot'}, () => ({afterRevision: '1', diff: {value: {n: 1}}}));
  for (let i = 0; i < 2; i++) sink!.emit({...header, op: 'read'}, () => ({beforeRevision: '2', afterRevision: '2'}));
  value.n = 99;
  expect(read).toHaveBeenCalledExactlyOnceWith(target, 'A');
  expect(unwrap(api.frame(scope, 2))).toMatchObject({event: {op: 'snapshot'}, value: {n: 2}});
  expect(unwrap(api.frame(scope, 4))).toMatchObject({event: {op: 'read'}, value: {n: 2}});
  expect(unwrap(api.stats(scope)).counts).toMatchObject({read: 2, write: 0});
  sink!.emit({...header, op: 'write'}, () => ({beforeRevision: '3', afterRevision: '4', diff: {value: 4}}));
  runtime.emit('BEFORE_EXECUTE');
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed.mock.calls[0]![0]).not.toHaveProperty('before');
  api.dispose();
});
