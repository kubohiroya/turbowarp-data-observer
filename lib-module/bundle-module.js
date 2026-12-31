import { extensionConfig } from './config.js';
import { DataObserverExtension } from './extension.js';
export { DataObserverExtension };
export const bundleModuleMetadata = Object.freeze({
    formatVersion: 1,
    id: extensionConfig.id,
    unsandboxed: extensionConfig.unsandboxed ? 'required' : 'not-needed'
});
/** The host owns the provider and registers the extension explicitly. */
export function createExtension(scratch, api) {
    return new DataObserverExtension(scratch, api);
}
export { createObserver } from './sessions.js';
export { createScratchObserver, scopeFor } from './source.js';
