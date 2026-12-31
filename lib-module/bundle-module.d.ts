import { DataObserverExtension } from './extension.js';
import type { Observer } from './api.js';
import type { ExtensionModuleMetadata, ScratchApi } from './runtime-api.js';
export type * from './api.js';
export type * from './runtime-api.js';
export { DataObserverExtension };
export declare const bundleModuleMetadata: ExtensionModuleMetadata;
/** The host owns the provider and registers the extension explicitly. */
export declare function createExtension(scratch: ScratchApi, api?: Observer): DataObserverExtension;
export { createObserver } from './sessions.js';
export { createScratchObserver, scopeFor, type Runtime, type Target, type StructuredSource } from './source.js';
