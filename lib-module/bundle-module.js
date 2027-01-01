import { moduleMetadata } from '@kubohiroya/turbowarp-runtime-adapter/extension';
import { extensionConfig } from './config.js';
import { DataObserverExtension } from './extension.js';
export { DataObserverExtension };
export const bundleModuleMetadata = moduleMetadata(extensionConfig);
/** The host owns the provider and registers the extension explicitly. */
export function createExtension(scratch, api) {
    return new DataObserverExtension(scratch, api);
}
export { createObserver } from './sessions.js';
export { createScratchObserver, scopeFor } from './source.js';
