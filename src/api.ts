// Draft contract for https://github.com/kubohiroya/turbowarp-plus-packages/issues/431. External references are supplied by the host.
export type Scope = {targetId: string, cloneId?: string, name: string};
export type Op = 'read' | 'write' | 'insert' | 'delete' | 'swap' | 'compare' | 'failed';
export type Stats = {active: boolean, counts: Record<Op, number>,
  retained: number, dropped: number, lastSequence: number};
export type Result<T> = {ok: true, value: T} | {ok: false, code: string};

export interface Observer<Frame = unknown, TraceEvent = unknown, EventSymbol = unknown, FunctionRef = unknown> {
  start(scope: Scope, mode: 'counts' | 'history'): Result<void>;
  compare(scope: Scope): Result<void>;
  stats(scope: Scope): Result<Stats>;
  frame(scope: Scope, index: number): Result<Readonly<Frame>>;
  bindChange(scope: Scope, event: EventSymbol, predicate?: FunctionRef): Result<() => void>;
  onChange(scope: Scope, fn: (event: TraceEvent) => void): () => void;
  stop(scope: Scope): Result<void>;
  clear(scope: Scope): Result<void>;
  dispose(): void;
}
