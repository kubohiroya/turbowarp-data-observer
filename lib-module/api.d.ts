export type Scope = {
    targetId: string;
    cloneId?: string;
    name: string;
};
export type Op = 'read' | 'write' | 'insert' | 'delete' | 'swap' | 'compare' | 'failed';
export type Stats = {
    active: boolean;
    counts: Record<Op, number>;
    retained: number;
    dropped: number;
    lastSequence: number;
};
export type Result<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    code: string;
};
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
/** Narrow, structural view of the public Algorithm Trace / Structured Data ports. */
export type DataHeader = Scope & {
    op: 'snapshot' | 'write' | 'read' | 'insert' | 'delete' | 'swap';
    threadId: string;
    path: string;
};
export type Detail = {
    beforeRevision?: string;
    afterRevision?: string;
    error?: {
        code: string;
    };
    diff?: unknown;
};
export type TraceRecord = Detail & {
    op: string;
    path?: string;
    sequence: number;
    threadId: string;
};
export type Frame = {
    event: TraceRecord;
    counts: Stats['counts'];
    value: unknown;
    elapsed: number;
    bytes: number;
};
export interface Sink {
    hasSubscribers(scope: Scope): boolean;
    emit(header: DataHeader, detail: () => Detail): void;
}
interface Trace extends Sink {
    subscribe(scope: Scope, fn: (event: TraceRecord) => void): () => void;
    emit(header: DataHeader | (Scope & {
        op: 'compare';
        threadId: string;
        path: string;
    }), detail?: () => Detail): void;
    stop(): void;
}
export type History = {
    frames: Frame[];
    counts: Stats['counts'];
    readonly dropped: number;
    append(event: TraceRecord, elapsed: number): void;
};
export interface TraceEngine {
    TraceSession: new (runId: string) => Trace;
    createHistory(options: {
        limit: number;
        capacity: number;
    }): History;
}
export type Change = Scope & {
    op: string;
    path: string;
    sequence: number;
    beforeRevision?: string;
    afterRevision?: string;
    before?: unknown;
    after?: unknown;
};
export type NotificationStats = {
    undelivered: number;
    conditionErrors: number;
};
export interface Limits {
    frames?: number;
    bytes?: number;
    totalBytes?: number;
    sessions?: number;
    pending?: number;
    pendingBytes?: number;
}
export interface Emitter {
    isCurrent?(): boolean;
    bind(source: object, event: unknown): Result<() => void>;
    tryEmit(source: object, data: Change): {
        accepted: number;
        full: number;
        unavailable: number;
    };
}
export interface ObservationSource {
    observe(scope: Scope, sink: Sink): (() => void) | undefined;
    events?(scope: Scope): Emitter | undefined;
    evaluate?(scope: Scope, fn: unknown, change: Change, signal: AbortSignal): Promise<Result<unknown>>;
    schedule?(callback: () => void): void;
    changed?(change: Change, missed?: () => void): void;
}
export interface DataObserver extends Observer<Frame, Change> {
    start(scope: Scope, mode?: 'counts' | 'history'): Result<void>;
    notificationStats(scope: Scope): Result<NotificationStats>;
    unbind(scope: Scope): Result<void>;
    removeTarget(id: string): void;
    reset(): void;
    changeFor?(thread: object): Change | undefined;
    names?(): readonly string[];
}
export declare const success: <T>(value: T) => Result<T>;
export declare const failure: (code: string) => {
    ok: false;
    code: string;
};
export {};
