import {describe, expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseExtensionBuildSettings} from '@kubohiroya/turbowarp-extension-manifest/build-profile';
import {bundleModuleMetadata, createExtension, type Observer, type ScratchApi} from '../src/bundle-module.js';
import {extensionConfig} from '../src/config.js';
import definitions from '../src/block-definitions.json' with {type: 'json'};

function host(language: string): ScratchApi {
  return {
    extensions: {unsandboxed: false, register: vi.fn()},
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
    Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
    translate: Object.assign((message: string | {default: string}) =>
      typeof message === 'string' ? message : message.default, {language})
  };
}

describe('Data Observer', () => {
  it('matches the build settings, block definition and icon', () => {
    expect(parseExtensionBuildSettings(extensionConfig).id).toBe('kubohiroyadataobserver');
    expect(bundleModuleMetadata.id).toBe(extensionConfig.id);
    expect(extensionConfig.blockIconURI).toBe('data:image/svg+xml;base64,' +
      readFileSync('assets/block-icon.svg').toString('base64'));
    const scratch = host('en');
    const instance = createExtension(scratch);
    expect(scratch.extensions.register).not.toHaveBeenCalled();
    expect(instance.getInfo().blocks.slice(0, 1)).toEqual([{
      opcode: 'hasProvider', blockType: 'Boolean', text: definitions.blocks[0]!.text, arguments: {}
    }]);
    expect(instance.hasProvider()).toBe(false);
  });

  it('keeps provider state per instance and never calls it during inspection', () => {
    const provider = new Proxy({} as Observer, {get() { throw Error('unexpected provider access'); }});
    const scratch = host('ja-JP');
    const connected = createExtension(scratch, provider);
    expect(connected.getInfo().name).toBe('データ観察');
    expect(connected.getInfo().blocks[0]?.text).toBe('データ観察 API に接続している');
    expect(connected.api).toBe(provider);
    expect(connected.hasProvider()).toBe(true);
    expect(createExtension(scratch).hasProvider()).toBe(false);
  });
});

it('exposes a non-edge-triggered hat and distinguishes null from a deleted value', async () => {
  const trace = await import('@kubohiroya/turbowarp-algorithm-trace');
  const {createObserver} = await import('../src/bundle-module.js');
  let sink: import('../src/api.js').Sink;
  const observer = createObserver(trace, {observe(_, s) { sink = s; return () => {}; }});
  const ext = createExtension(host('ja'), observer);
  expect(ext.getInfo().blocks.find(b => b.opcode === 'whenChanged')).toMatchObject({isEdgeActivated: false});
  const util = {thread: {}, target: {id: 't'}};
  const a = {NAME: 'A', MODE: 'history', INDEX: 1, FIELD: 'json'};
  ext.start(a, util);
  const header = {name: 'A', path: '$', targetId: 't', threadId: 'thread'};
  sink!.emit({...header, op: 'write'}, () => ({afterRevision: '1', diff: {value: null}}));
  sink!.emit({...header, op: 'delete'}, () => ({beforeRevision: '1', diff: {deleted: true}}));
  expect(ext.frame(a, util)).toBe('null');
  expect(ext.frame({...a, INDEX: 2}, util)).toBe('');
  expect(ext.lastError({}, util)).toBe('NO_VALUE');
  expect(ext.lastError({}, {...util, thread: {}})).toBe('');
  ext.compare(a, util);
  expect(ext.count({...a, OP: 'compare'}, util)).toBe(1);
  expect(ext.lastError({}, util)).toBe('');
  ext.stop(a, util);
  expect(ext.active(a, util)).toBe(false);
  expect(ext.stats({...a, STAT: 'retained'}, util)).toBe(3);
});

it('resolves the registered source lazily, isolates replacements and disconnects on disposal', async () => {
  const {EventEmitter} = await import('node:events');
  const {standalone} = await import('../src/standalone.js');
  const target = {id: 'original'};
  const runtime = Object.assign(new EventEmitter(), {targets: [target]});
  const _loadedExtensions = new Map<string, string>();
  const detach = vi.fn();
  const first = {observe: vi.fn(() => detach)};
  const second = {observe: vi.fn(() => vi.fn())};
  const get = vi.fn((name: string) => name === 'unsandboxed.1.kubohiroyastructureddata' ? first : second);
  const manager = {_loadedExtensions, getExtensionServicePort: () => ({version: 1, get})};
  const scratch = {...host('en'), vm: {runtime, extensionManager: manager}};
  const sandbox = standalone(scratch);
  scratch.extensions.unsandboxed = true;
  const observer = standalone(scratch);
  const args = {NAME: 'A', MODE: 'counts', OP: 'compare'};
  const util = {target, thread: {}};
  observer.start(args, util);
  expect(observer.lastError({}, util)).toBe('UNAVAILABLE');
  _loadedExtensions.set('kubohiroyastructureddata', 'unsandboxed.1.other');
  expect(observer.hasProvider()).toBe(false);
  _loadedExtensions.set('kubohiroyastructureddata', 'unsandboxed.1.kubohiroyastructureddata');
  expect(sandbox.hasProvider()).toBe(false);
  expect(get).not.toHaveBeenCalled();
  expect(observer.hasProvider()).toBe(true);
  expect(runtime.eventNames()).toEqual([]);
  observer.start(args, util);
  observer.compare(args, util);
  expect(observer.count(args, util)).toBe(1);
  expect(first.observe).toHaveBeenCalledOnce();
  _loadedExtensions.set('kubohiroyastructureddata', 'unsandboxed.2.kubohiroyastructureddata');
  expect(observer.active(args, util)).toBe(false);
  expect(detach).toHaveBeenCalledOnce();
  observer.start(args, util);
  expect(second.observe).toHaveBeenCalledOnce();
  expect(observer.count(args, util)).toBe(0);
  get.mockImplementationOnce(() => { throw Error('ownership changed'); });
  observer.start(args, util);
  expect(observer.lastError({}, util)).toBe('UNAVAILABLE');
  _loadedExtensions.clear();
  expect(observer.hasProvider()).toBe(false);
  expect(runtime.eventNames()).toEqual([]);
  _loadedExtensions.set('kubohiroyastructureddata', 'unsandboxed.1.kubohiroyastructureddata');
  observer.start(args, util);
  observer.dispose();
  expect(observer.hasProvider()).toBe(false);
  expect(detach).toHaveBeenCalledTimes(2);
  expect(runtime.eventNames()).toEqual([]);
});

it('uses only the public v1 lookup when present and drops a lost provider', async () => {
  const {EventEmitter} = await import('node:events');
  const {standalone} = await import('../src/standalone.js');
  const target = {id: 'sprite'};
  const runtime = Object.assign(new EventEmitter(), {targets: [target]});
  const detach = vi.fn();
  const source = {observe: vi.fn(() => detach)};
  const get = vi.fn(() => source);
  const getById = vi.fn((id: string): object | undefined => id === 'kubohiroyastructureddata' ? source : undefined);
  const port = {version: 1, get, getById};
  const privateLookup = vi.fn(() => new Map([['kubohiroyastructureddata', 'unsandboxed.1.kubohiroyastructureddata']]));
  const manager = {
    get _loadedExtensions() { return privateLookup(); },
    getExtensionServicePort: vi.fn(() => port)
  };
  const scratch = {...host('ja'), vm: {runtime, extensionManager: manager}};
  scratch.extensions.unsandboxed = true;
  const observer = standalone(scratch);
  const args = {NAME: 'A', MODE: 'counts'};
  const util = {target, thread: {}};
  observer.start(args, util);
  expect(getById).toHaveBeenCalledWith('kubohiroyastructureddata');
  expect(source.observe).toHaveBeenCalledOnce();
  getById.mockReturnValueOnce(undefined);
  expect(observer.active(args, util)).toBe(false);
  expect(observer.lastError({}, util)).toBe('UNAVAILABLE');
  expect(detach).toHaveBeenCalledOnce();
  expect(runtime.eventNames()).toEqual([]);
  getById.mockReturnValueOnce({observe: false});
  expect(observer.hasProvider()).toBe(false);
  getById.mockImplementationOnce(() => { throw Error('changed'); });
  expect(observer.hasProvider()).toBe(false);
  manager.getExtensionServicePort.mockImplementationOnce(() => { throw Error('unavailable'); });
  expect(observer.hasProvider()).toBe(false);
  port.version = 2;
  expect(observer.hasProvider()).toBe(false);
  expect(get).not.toHaveBeenCalled();
  expect(privateLookup).not.toHaveBeenCalled();
  observer.dispose();
});

it('drops a pending change when the registered service is replaced before the next VM step', async () => {
  const {EventEmitter} = await import('node:events');
  const {standalone} = await import('../src/standalone.js');
  const target = {id: 'sprite'};
  const runtime = Object.assign(new EventEmitter(), {targets: [target], startHats: vi.fn(() => [])});
  const scratch = {...host('en'), vm: {runtime, extensionManager: {
    getExtensionServicePort: () => ({version: 1, get: vi.fn(), getById: () => owner})
  }}};
  scratch.extensions.unsandboxed = true;
  const observer = standalone(scratch);
  const release = vi.fn();
  let sink!: import('../src/api.js').Sink;
  let owner: object = {observe(_target: object, _scope: object, next: typeof sink) { sink = next; return release; }};
  const args = {NAME: 'A', MODE: 'history'};
  const util = {target, thread: {}};
  observer.start(args, util);
  sink.emit({targetId: target.id, name: 'A', threadId: 'thread', op: 'write', path: '$'},
    () => ({afterRevision: '1', diff: {value: 1}}));
  owner = {observe: () => vi.fn()};
  runtime.emit('BEFORE_EXECUTE');
  expect(runtime.startHats).not.toHaveBeenCalled();
  expect(release).toHaveBeenCalledOnce();
  expect(runtime.eventNames()).toEqual([]);
  observer.start(args, util);
  expect(observer.stats({...args, STAT: 'retained'}, util)).toBe(0);
  observer.dispose();
});
