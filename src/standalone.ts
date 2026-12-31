import * as trace from '@kubohiroya/turbowarp-algorithm-trace';
import {DataObserverExtension} from './extension.js';
import {createScratchObserver, type Runtime, type StructuredSource} from './source.js';
import type {ScratchApi} from './runtime-api.js';

interface Manager {
  _loadedExtensions?: ReadonlyMap<string, string>;
  getExtensionServicePort?(): {version: number; get(name: string): Partial<StructuredSource> | undefined};
}

function sourceFor(manager?: Manager) {
  const name = manager?._loadedExtensions?.get('kubohiroyastructureddata');
  if (!name) return;
  const port = manager?.getExtensionServicePort?.();
  if (port?.version !== 1) return;
  try {
    const service = port.get(name);
    if (typeof service?.observe === 'function') return service as StructuredSource;
  } catch {
    // The loader rejects a service whose ownership has changed.
    return undefined;
  }
}

// Observe the provider registered in this VM. A second Structured Data instance
// would have a different registry and could never see the project's operations.
export function standalone(scratch: ScratchApi & {vm?: {runtime: Runtime; extensionManager?: Manager}}) {
  const vm = scratch.extensions.unsandboxed && scratch.vm;
  let source: StructuredSource | undefined;
  let observer: ReturnType<typeof createScratchObserver> | undefined;
  let disposed = false;
  function disconnect() {
    observer?.dispose();
    observer = undefined;
    source = undefined;
  }
  function activeSource() {
    const next = !disposed && vm ? sourceFor(vm.extensionManager) : undefined;
    if (source !== next) disconnect();
    return next;
  }
  function current() {
    if (disposed || !vm) return;
    const next = activeSource();
    if (!observer && next) {
      observer = createScratchObserver(trace, vm.runtime, next);
      source = next;
    }
    return observer;
  }
  return Object.assign(new DataObserverExtension(scratch, current), {
    hasProvider: () => !!activeSource(),
    dispose() {
      disposed = true;
      disconnect();
    }
  });
}
