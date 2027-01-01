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

function project() {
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
  return {data, target, util, api, runtime};
}

describe('real project operations', () => {
  it('keeps the adapter across project loads and releases it only on explicit disposal', async () => {
    const {api, data, util, runtime} = project();
    for (const value of [1, 2]) {
      runtime.emit('RUNTIME_DISPOSED');
      runtime.emit('PROJECT_LOADED');
      expect(api.stats(scope)).toEqual({ok: false, code: 'NOT_FOUND'});
      unwrap(api.start(scope));
      data.parseJson({NAME: 'A', TEXT: String(value)}, util);
      expect(unwrap(api.stats(scope)).counts.write).toBe(1);
      expect(runtime.listenerCount('BEFORE_EXECUTE')).toBe(1);
    }
    api.dispose();
    expect(runtime.listenerCount('BEFORE_EXECUTE')).toBe(0);
    expect(api.start(scope)).toEqual({ok: false, code: 'UNAVAILABLE'});
    await data.dispose();
  });

  it('separates deletion and recreation, defers receiver writes and drops pending work on restart', async () => {
    const {api, data, util, runtime} = project();
    const write = (n: number) => data.parseJson({NAME: 'A', TEXT: String(n)}, util);
    write(1);
    unwrap(api.start(scope, 'history'));
    const received: Change[] = [];
    api.onChange(scope, change => {
      received.push(change);
      if (change.after === 2) write(3);
    });
    data.deleteStructuredData({NAME: 'A'}, util);
    write(2);
    runtime.emit('BEFORE_EXECUTE');
    expect(received.map(({before, after}) => [before, after])).toEqual([[1, undefined], [undefined, 2]]);
    runtime.emit('BEFORE_EXECUTE');
    expect(received[2]).toMatchObject({before: 2, after: 3});
    expect(unwrap(api.stats(scope)).counts).toMatchObject({delete: 1, write: 2});
    write(4);
    runtime.emit('PROJECT_START');
    unwrap(api.start(scope));
    runtime.emit('BEFORE_EXECUTE');
    expect(received).toHaveLength(3);
    expect(unwrap(api.stats(scope)).counts.write).toBe(0);
    api.dispose();
    await data.dispose();
  });

  it('preserves binary search results and original failures with and without observation', async () => {
    const {api, data, util} = project();
    data.parseJson({NAME: 'A', TEXT: '[1,3,5,7,9]'}, util);
    const search = (needle: number, observing: boolean) => {
      let low = 0, high = 4;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const value = Number(data.getJsonAtPath({NAME: 'A', PATH: '$[' + mid + ']'}, util));
        if (observing) unwrap(api.compare(scope));
        if (value === needle) return mid;
        if (value < needle) low = mid + 1;
        else high = mid - 1;
      }
      return -1;
    };
    const failedRead = () => {
      try { data.getJsonAtPath({NAME: 'A', PATH: '$[9]'}, util); }
      catch (error) {
        if (error instanceof Error && 'code' in error) return {message: error.message, code: error.code};
        throw error;
      }
      throw Error('Expected an out-of-bounds failure');
    };
    const run = (observing: boolean) => ({
      hit: search(9, observing), miss: search(0, observing), error: failedRead()
    });
    const baseline = run(false);
    expect(baseline).toMatchObject({hit: 4, miss: -1});
    for (const mode of ['counts', 'history'] as const) {
      unwrap(api.start(scope, mode));
      expect(run(true)).toEqual(baseline);
      const stats = unwrap(api.stats(scope));
      expect(stats.counts).toMatchObject({read: 5, compare: 5, failed: 1, write: 0, swap: 0});
      if (mode === 'counts') expect(stats.retained).toBe(0);
      else expect(unwrap(api.frame(scope, stats.retained)).event.error?.code).toEqual(baseline.error.code);
      unwrap(api.stop(scope));
    }
    expect(data.getJsonAtPath({NAME: 'A', PATH: '$'}, util)).toBe('[1,3,5,7,9]');
    api.dispose();
    await data.dispose();
  });

  it.each([[[3, 2, 1], 3], [[1, 2, 3], 0]] as const)('counts bubble sort swaps for %j', async (initial, swaps) => {
    const {data, target, util, api} = project();
    const panel = new trace.TraceSession('panel');
    const panelEvent = vi.fn();
    panel.subscribe(scope, panelEvent);
    const disconnect = data.observe(target, scope, panel);
    data.parseJson({NAME: 'A', TEXT: JSON.stringify(initial)}, util);
    unwrap(api.start(scope));
    const rows = [...initial];
    for (let end = rows.length - 1; end > 0; end--) {
      for (let i = 0; i < end; i++) {
        unwrap(api.compare(scope));
        if (rows[i]! <= rows[i+1]!) continue;
        data.swapItems({NAME: 'A', PATH: '$', A: i, B: i+1}, util);
        [rows[i], rows[i+1]] = [rows[i+1]!, rows[i]!];
      }
    }
    expect(unwrap(api.stats(scope)).counts).toMatchObject({compare: 3, swap: swaps, read: 0, write: 0});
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

it('isolates failed scripts and accounts for busy or ambiguous fallback hats', () => {
  const scripts = ['A', 'A'];
  const target = {id: scope.targetId, blocks: {
    getScripts: () => Object.keys(scripts),
    getBlock: (id: string) => ({opcode: 'kubohiroyadataobserver_whenChanged',
      fields: {NAME: {value: scripts[Number(id)]}}})
  }};
  const thread = {};
  const startScript = vi.fn((id: string) => {
    if (id === '0') throw Error('Removed script');
    return thread;
  });
  let port: {startScript: typeof startScript} | undefined = {startScript};
  const runtime = Object.assign(new EventEmitter(), {targets: [target], startHats: vi.fn(() => [{}]),
    getThreadExecutionPort: () => port});
  let sink: Sink;
  const api = createScratchObserver(trace, runtime, {observe(_, __, s) { sink = s; return () => {}; }});
  unwrap(api.start(scope));
  const emit = (value: number) => {
    sink.emit({...header, op: 'write'}, () => ({afterRevision: String(value), diff: {value}}));
    runtime.emit('BEFORE_EXECUTE');
  };
  emit(1);
  expect(api.changeFor?.(thread)?.after).toBe(1);
  expect(unwrap(api.notificationStats(scope)).undelivered).toBe(1);
  port = undefined;
  emit(2);
  expect(unwrap(api.notificationStats(scope)).undelivered).toBe(2);
  scripts.push('a');
  emit(3);
  expect(runtime.startHats).toHaveBeenCalledOnce();
  expect(unwrap(api.notificationStats(scope)).undelivered).toBe(4);
  expect(unwrap(api.stats(scope)).counts.write).toBe(3);
  api.dispose();
});

it('invalidates the old Events binding while a predicate is waiting and allows the same registration again', async () => {
  const target = {id: scope.targetId};
  const key = Symbol.for('@kubohiroya/turbowarp-events/events/v1');
  const makePort = () => {
    const detach = vi.fn();
    const tryEmit = vi.fn(() => ({accepted: 1, full: 0, unavailable: 0}));
    return {detach, tryEmit, forTarget: () => ({bind: () => ({ok: true, value: detach}), tryEmit})};
  };
  const previous = makePort();
  const next = makePort();
  let resolve!: (r: Result<boolean>) => void;
  const calls = {callResult: vi.fn().mockImplementationOnce(() => new Promise(done => {resolve = done;}))
    .mockResolvedValue({ok: true, value: true})};
  const runtime = Object.assign(new EventEmitter(), {targets: [target], [key]: previous,
    [Symbol.for('@kubohiroya/turbowarp-named-functions/function-calls/v1')]: calls});
  let sink!: Sink;
  const api = createScratchObserver(trace, runtime, {observe(_, __, s) {sink = s; return vi.fn();}});
  unwrap(api.start(scope, 'history'));
  const stale = unwrap(api.bindChange(scope, 'E', 'check'));
  function change(n: number) {
    sink.emit({...header, op: 'write'}, () => ({afterRevision: String(n), diff: {value: n}}));
    runtime.emit('BEFORE_EXECUTE');
  }
  change(1);
  Reflect.set(runtime, key, next);
  resolve({ok: true, value: true});
  await tick();
  expect(previous.tryEmit).not.toHaveBeenCalled();
  expect(previous.detach).toHaveBeenCalledOnce();
  expect(unwrap(api.notificationStats(scope))).toEqual({undelivered: 1, conditionErrors: 0});
  unwrap(api.bindChange(scope, 'E', 'check'));
  stale();
  change(2);
  await tick();
  expect(next.tryEmit).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({after: 2}));
  expect(unwrap(api.stats(scope)).counts.write).toBe(2);
  expect(unwrap(api.frame(scope, 1)).value).toBe(1);
  api.dispose();
  expect(next.detach).toHaveBeenCalledOnce();
});
