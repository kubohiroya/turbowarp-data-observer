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
