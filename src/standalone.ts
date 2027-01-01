import * as trace from '@kubohiroya/turbowarp-algorithm-trace';
import {DataObserverExtension} from './extension.js';
import {createScratchObserver, type Runtime, type StructuredSource} from './source.js';
import type {ScratchApi} from './runtime-api.js';

const structuredId = 'kubohiroyastructureddata';

interface Manager {
  _loadedExtensions?: ReadonlyMap<string, string>;
  getExtensionServicePort?(): {
    version: number;
    getById?(id: string): object | undefined;
    get(name: string): object | undefined;
  };
}

function sourceFor(manager?: Manager): StructuredSource | undefined {
  try {
    const port = manager?.getExtensionServicePort?.();
    if (port?.version !== 1) return;
    let service: Partial<StructuredSource> | undefined;
    if (port.getById !== undefined) {
      // An ownership failure must never fall back to a VM registration.
      service = port.getById(structuredId);
    } else {
      // Older v1 ports expose only the service name.
      const name = manager?._loadedExtensions?.get(structuredId);
      if (typeof name !== 'string' || !/^unsandboxed\.[0-9]+\.kubohiroyastructureddata$/.test(name)) return;
      service = port.get(name);
    }
    if (typeof service?.observe === 'function') return service as StructuredSource;
  } catch {
    // Incompatible hosts and stale registrations must not abort a project.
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
    if (observer && vm) (vm.runtime.off ?? vm.runtime.removeListener)?.call(vm.runtime, 'BEFORE_EXECUTE', activeSource);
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
      // Check ownership before the adapter drains a batch, even without another block call.
      vm.runtime.on('BEFORE_EXECUTE', activeSource);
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
