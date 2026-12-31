import { type DataObserver, type Limits, type Scope, type Sink, type TraceEngine } from './api.js';
export type Target = {
    id: string;
    isOriginal?: boolean;
    sprite?: {
        clones: readonly Target[];
    };
    blocks?: {
        getScripts(): readonly string[];
        getBlock(id: string): {
            opcode: string;
            fields?: {
                NAME?: {
                    value: unknown;
                };
            };
        } | undefined;
    };
};
export type Runtime = {
    targets: readonly Target[];
    _stopThread?(thread: object): void;
    getEditingTarget?(): Target | undefined;
    getThreadExecutionPort?(): {
        startScript(id: string, target: Target): object;
    } | undefined;
    startHats?(opcode: string, matchFields: {
        NAME: string;
    }, target: Target): readonly object[];
    on(event: string, listener: (target?: Target) => void): unknown;
    off?(event: string, listener: (target?: Target) => void): unknown;
    removeListener?(event: string, listener: (target?: Target) => void): unknown;
};
interface Candidate {
    reference: {
        namespace: string;
        kind: string;
        scope: string;
        name: string;
    };
    observable: boolean;
}
export interface StructuredSource {
    observe(target: object, scope: {
        targetId: string;
        cloneId?: string;
    }, sink: Sink): () => void;
    listObservationCandidates?(target: object): readonly Candidate[];
}
export declare function scopeFor(target: Target, name: string): Scope;
/** Use an independent trace per name. The host owns the provider and the editor panel. */
export declare function createScratchObserver(engine: TraceEngine, runtime: Runtime, structured: StructuredSource, limits?: Limits): DataObserver;
export {};
