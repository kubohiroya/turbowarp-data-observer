import { failure, success } from './api.js';
import { changes } from './changes.js';
const key = (s) => JSON.stringify([s.targetId, s.cloneId ?? null, s.name]);
/** One owner per VM. Never reset the shared editor trace hub. */
export function createObserver(engine, source, limits = {}) {
    const { frames = 1000, bytes = 2 * 1024 * 1024, totalBytes = 16 * 1024 * 1024, sessions = 32, pending = 64, pendingBytes = 2 * 1024 * 1024 } = limits;
    for (const value of [frames, bytes, totalBytes, sessions, pending, pendingBytes]) {
        if (!Number.isSafeInteger(value) || value < 0)
            throw new RangeError('Invalid observation limit');
    }
    let generation = 0;
    let disposed = false;
    const store = new Map();
    function make(scope, history) {
        const trace = new engine.TraceSession('observer-' + ++generation);
        const log = engine.createHistory({ limit: history ? frames : 0, capacity: history ? bytes : 0 });
        const notifications = changes(scope, source, pending, pendingBytes);
        let lastSequence = 0;
        let current;
        let revision;
        let detach;
        let active = true;
        const startTime = Date.now();
        trace.subscribe(scope, event => {
            if (!active)
                return;
            lastSequence = event.sequence;
            const diff = event.diff;
            const mutation = !event.error && ['write', 'insert', 'swap', 'delete'].includes(event.op);
            const changed = mutation && event.beforeRevision !== event.afterRevision;
            // A direct write through data/v1 may have skipped the recorded revision.
            const before = revision === event.beforeRevision ? current : undefined;
            if (event.op === 'snapshot' || changed) {
                current = diff?.deleted ? undefined : diff?.value;
                revision = event.afterRevision;
            }
            // Algorithm Trace expects a post-image even for an unchanged write.
            const record = mutation && !changed && !diff?.deleted
                ? { ...event, diff: { ...diff, value: current } } : event;
            log.append(record, Date.now() - startTime);
            if (changed) {
                const update = { ...scope, op: event.op, path: event.path ?? '$', sequence: lastSequence };
                if (event.beforeRevision !== undefined)
                    update.beforeRevision = event.beforeRevision;
                if (event.afterRevision !== undefined)
                    update.afterRevision = event.afterRevision;
                if (before !== undefined)
                    update.before = before;
                if (current !== undefined)
                    update.after = current;
                notifications.add(update);
            }
            if ((changed || event.op === 'snapshot') && current !== undefined && 3 * JSON.stringify(current).length > pendingBytes)
                current = undefined;
        });
        return {
            scope, history, trace, log, notifications,
            get lastSequence() { return lastSequence; },
            get active() { return active; },
            connect() {
                detach = source.observe(scope, trace);
                return !!detach;
            },
            stop() {
                if (!active)
                    return;
                active = false;
                notifications.stop();
                trace.stop();
                detach?.();
                detach = undefined;
                current = undefined;
            }
        };
    }
    function remove(token) {
        store.get(token)?.stop();
        store.delete(token);
    }
    function reset() { for (const token of store.keys())
        remove(token); }
    return {
        start(scope, mode = 'counts') {
            if (disposed)
                return failure('UNAVAILABLE');
            if (!scope.name.trim() || !scope.targetId || scope.name !== scope.name.trim())
                return failure('INVALID_SCOPE');
            if (mode !== 'history' && mode !== 'counts')
                return failure('INVALID_MODE');
            const token = key(scope);
            const old = store.get(token);
            if (old?.active)
                return failure('ALREADY_ACTIVE');
            if (!old && store.size >= sessions)
                return failure('LIMIT');
            const reserved = [...store.values()].filter(s => s !== old && s.history).length;
            if (mode === 'history' && (reserved + 1) * bytes > totalBytes)
                return failure('LIMIT');
            const next = make({ ...scope }, mode === 'history');
            try {
                if (next.connect()) {
                    store.set(token, next);
                    return success(undefined);
                }
            }
            catch { /* Leave previous results intact when the provider is unavailable. */ }
            next.stop();
            return failure('UNAVAILABLE');
        },
        compare(scope) {
            const session = store.get(key(scope));
            if (!session?.active)
                return failure('NOT_ACTIVE');
            session.trace.emit({ ...scope, op: 'compare', threadId: 'explicit', path: '$' });
            return success(undefined);
        },
        stats(scope) {
            const session = store.get(key(scope));
            if (!session)
                return failure('NOT_FOUND');
            const { active, log, lastSequence } = session;
            return success({ active, counts: { ...log.counts }, retained: log.frames.length, dropped: log.dropped, lastSequence });
        },
        notificationStats(scope) {
            const session = store.get(key(scope));
            return session ? success({ ...session.notifications.stats }) : failure('NOT_FOUND');
        },
        frame(scope, index) {
            const session = store.get(key(scope));
            if (!session)
                return failure('NOT_FOUND');
            if (!session.history)
                return failure('NO_HISTORY');
            if (!Number.isSafeInteger(index) || index < 1 || index > session.log.frames.length)
                return failure('OUT_OF_RANGE');
            return success(structuredClone(session.log.frames[index - 1]));
        },
        bindChange(scope, event, predicate) {
            const session = store.get(key(scope));
            if (!session?.active)
                return failure('NOT_ACTIVE');
            try {
                return session.notifications.bind(event, predicate);
            }
            catch {
                return failure('UNAVAILABLE');
            }
        },
        unbind(scope) {
            const session = store.get(key(scope));
            if (!session?.active)
                return failure('NOT_ACTIVE');
            session.notifications.unbind();
            return success(undefined);
        },
        onChange(scope, fn) {
            const session = store.get(key(scope));
            return session?.active ? session.notifications.subscribe(fn) : () => { };
        },
        stop(scope) {
            const session = store.get(key(scope));
            if (!session?.active)
                return failure('NOT_ACTIVE');
            session.stop();
            return success(undefined);
        },
        clear(scope) { remove(key(scope)); return success(undefined); },
        removeTarget(id) {
            for (const [token, { scope }] of store)
                if (scope.targetId === id || scope.cloneId === id)
                    remove(token);
        },
        reset,
        dispose() { disposed = true; reset(); }
    };
}
