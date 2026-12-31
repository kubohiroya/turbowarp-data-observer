import {extensionConfig} from './config.js';
import definitions from './block-definitions.json' with {type: 'json'};
import type {ScratchApi, TurboWarpExtension} from './runtime-api.js';
import {failure, success, type Change, type DataObserver, type Frame, type Observer, type Op, type Result, type Scope} from './api.js';
import {scopeFor, type Target} from './source.js';

type Args = Record<string, unknown>;
type Util = {thread: object; target: Target};
type Provider = Observer & Partial<Pick<DataObserver, 'names' | 'notificationStats' | 'changeFor' | 'unbind'>>;
const labels: Record<string, string> = {
  counts: '回数のみ', history: '履歴付き', read: '読み取り', write: '書き込み',
  insert: '挿入', delete: '削除', swap: '交換', compare: '比較', failed: '失敗',
  retained: '保持数', dropped: '履歴破棄数', lastSequence: '最後の通し番号',
  undelivered: '未配信数', conditionErrors: '条件エラー数', sequence: '通し番号', op: '操作', path: 'パス',
  json: '操作後の JSON', error: '失敗コード', before: '変更前の JSON', after: '変更後の JSON',
  beforeRevision: '変更前の版', afterRevision: '変更後の版'
};
function json(value: unknown) {
  return value === undefined ? failure('NO_VALUE') : success(JSON.stringify(value));
}

export class DataObserverExtension implements TurboWarpExtension {
  private readonly errors = new WeakMap<object, string>();
  constructor(private readonly scratch: ScratchApi, private readonly provider?: Provider | (() => Provider | undefined)) {}

  get api(): Provider | undefined {
    return typeof this.provider === 'function' ? this.provider() : this.provider;
  }

  private get japanese() { return this.scratch.translate.language?.split('-')[0] === 'ja'; }

  getInfo() {
    return {
      id: extensionConfig.id,
      name: this.japanese ? 'データ観察' : this.scratch.translate(definitions.extensionName),
      docsURI: extensionConfig.docsURI,
      blockIconURI: extensionConfig.blockIconURI,
      menus: Object.fromEntries(Object.entries(definitions.menus).map(([key, menu]) => [
        key, Array.isArray(menu.items) ? {...menu, items: menu.items.map(value => ({
          value, text: this.japanese ? labels[value] : value
        }))} : menu
      ])),
      blocks: definitions.blocks.map(block => ({
        opcode: block.opcode,
        ...(block.blockType === 'EVENT' ? {isEdgeActivated: false} : {}),
        blockType: this.scratch.BlockType[block.blockType as keyof ScratchApi['BlockType']] ?? 'event',
        text: this.japanese ? block.ja : this.scratch.translate(block.text),
        arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, arg]) => [name, {
          ...arg, type: this.scratch.ArgumentType[arg.type as keyof ScratchApi['ArgumentType']]
        }]))
      }))
    };
  }

  hasProvider() { return this.api != null; }
  names() {
    const names = this.api?.names?.();
    return names?.length ? [...names] : ['A'];
  }
  lastError(_: Args, util: Util) { return this.errors.get(util.thread) ?? ''; }

  private run<T>(args: Args, util: Util, action: (api: Provider, scope: Scope) => Result<T>, fallback: false | '' = '') {
    const scope = scopeFor(util.target, String(args.NAME ?? ''));
    const api = this.api;
    const result = api ? action(api, scope) : failure('UNAVAILABLE');
    if (result.ok) {
      this.errors.delete(util.thread);
      return result.value;
    }
    this.errors.set(util.thread, result.code);
    return fallback;
  }
  start(a: Args, u: Util) { this.run(a, u, (p, s) => p.start(s, a.MODE === 'history' ? 'history' : 'counts')); }
  stop(a: Args, u: Util) { this.run(a, u, (p, s) => p.stop(s)); }
  clear(a: Args, u: Util) { this.run(a, u, (p, s) => p.clear(s)); }
  compare(a: Args, u: Util) { this.run(a, u, (p, s) => p.compare(s)); }
  bind(a: Args, u: Util) { this.run(a, u, (p, s) => p.bindChange(s, a.EVENT)); }
  bindIf(a: Args, u: Util) { this.run(a, u, (p, s) => p.bindChange(s, a.EVENT, a.FN)); }
  unbind(a: Args, u: Util) { this.run(a, u, (p, s) => p.unbind?.(s) ?? failure('UNAVAILABLE')); }

  active(a: Args, u: Util) {
    return this.run(a, u, (p, s) => {
      const result = p.stats(s);
      return result.ok ? success(result.value.active) : result.code === 'NOT_FOUND' ? success(false) : result;
    }, false);
  }
  count(a: Args, u: Util) {
    return this.run(a, u, (p, s) => {
      const result = p.stats(s);
      if (!result.ok) return result;
      const op = String(a.OP) as Op;
      return Object.hasOwn(result.value.counts, op) ? success(result.value.counts[op]) : failure('INVALID_FIELD');
    });
  }
  stats(a: Args, u: Util) {
    return this.run(a, u, (p, s) => {
      if (a.STAT === 'undelivered' || a.STAT === 'conditionErrors') {
        const result = p.notificationStats?.(s);
        return result?.ok ? success(result.value[a.STAT]) : result ?? failure('UNAVAILABLE');
      }
      const result = p.stats(s);
      if (!result.ok) return result;
      if (a.STAT === 'retained' || a.STAT === 'dropped' || a.STAT === 'lastSequence') return success(result.value[a.STAT]);
      return failure('INVALID_FIELD');
    });
  }
  frame(a: Args, u: Util) {
    return this.run<number | string>(a, u, (p, s) => {
      const result = p.frame(s, Number(a.INDEX));
      if (!result.ok) return result;
      const {event, value} = result.value as Frame;
      switch (a.FIELD) {
        case 'sequence': return success(event.sequence);
        case 'op': return success(event.op);
        case 'path': return success(event.path ?? '');
        case 'error': return success(event.error?.code ?? '');
        case 'json': return json(value);
        default: return failure('INVALID_FIELD');
      }
    });
  }
  change(a: Args, u: Util) {
    return this.run<string | number>(a, u, p => {
      const change: Change | undefined = p.changeFor?.(u.thread);
      if (!change) return failure('NO_CHANGE');
      switch (a.CHANGE) {
        case 'before': case 'after': return json(change[a.CHANGE]);
        case 'op': case 'path': case 'sequence': return success(change[a.CHANGE]);
        case 'beforeRevision': case 'afterRevision': return success(change[a.CHANGE] ?? '');
        default: return failure('INVALID_FIELD');
      }
    });
  }
}
