import { type DataObserver, type Limits, type ObservationSource, type TraceEngine } from './api.js';
/** One owner per VM. Never reset the shared editor trace hub. */
export declare function createObserver(engine: TraceEngine, source: ObservationSource, limits?: Limits): DataObserver;
