import {extensionConfig} from './config.js';
import {DataObserverExtension} from './extension.js';
import type {Observer} from './api.js';
import type {ExtensionModuleMetadata, ScratchApi} from './runtime-api.js';

export type * from './api.js';
export type * from './runtime-api.js';
export {DataObserverExtension};

export const bundleModuleMetadata: ExtensionModuleMetadata = Object.freeze({
  formatVersion: 1,
  id: extensionConfig.id,
  unsandboxed: extensionConfig.unsandboxed ? 'required' : 'not-needed'
});

/** The host owns the provider and registers the extension explicitly. */
export function createExtension(scratch: ScratchApi, api?: Observer): DataObserverExtension {
  return new DataObserverExtension(scratch, api);
}
export {createObserver} from './sessions.js';
export {createScratchObserver, scopeFor, type Runtime, type Target, type StructuredSource} from './source.js';
