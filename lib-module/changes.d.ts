import { type Change, type NotificationStats, type ObservationSource, type Scope } from './api.js';
type Listener = (change: Change) => void;
/** Every queued delivery remembers the listeners that existed at commit time. */
export declare function changes(scope: Scope, source: ObservationSource, maxPending: number, maxBytes: number): {
    stats: NotificationStats;
    bind: (event: unknown, predicate?: unknown) => import("./api.js").Result<() => void>;
    unbind: () => void;
    subscribe(fn: Listener): () => void;
    add(change: Change): void;
    stop(): void;
};
export {};
