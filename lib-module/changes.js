import { failure, success } from './api.js';
/** Every queued delivery remembers the listeners that existed at commit time. */
export function changes(scope, source, maxPending, maxBytes) {
    const listeners = new Set();
    const bindings = new Set();
    const stats = { undelivered: 0, conditionErrors: 0 };
    const queue = [];
    let held = 0;
    let busy = false;
    let scheduled = false;
    const delivery = [];
    let active = true;
    function bind(event, predicate) {
        if (!active)
            return failure('NOT_ACTIVE');
        for (const existing of bindings)
            if (!existing.current())
                existing.release();
        const port = source.events?.(scope);
        if (!port || (predicate !== undefined && !source.evaluate))
            return failure('UNAVAILABLE');
        const id = JSON.stringify([event, predicate]);
        const previous = [...bindings].find(b => b.id === id);
        if (previous)
            return success(previous.release);
        const key = {};
        const attached = port.bind(key, event);
        if (!attached.ok)
            return attached;
        const controller = new AbortController();
        function ready() {
            if (controller.signal.aborted)
                return false;
            if (subscription.current())
                return true;
            stats.undelivered++;
            subscription.release();
            return false;
        }
        const subscription = {
            id,
            current: () => port.isCurrent?.() ?? true,
            release() {
                if (!bindings.delete(subscription))
                    return;
                controller.abort();
                attached.value();
            },
            async send(change) {
                const { signal } = controller;
                if (!ready())
                    return;
                if (predicate !== undefined) {
                    try {
                        const result = await source.evaluate(scope, predicate, structuredClone(change), signal);
                        if (!ready())
                            return;
                        if (!result.ok || typeof result.value !== 'boolean') {
                            stats.conditionErrors++;
                            return;
                        }
                        if (!result.value)
                            return;
                    }
                    catch {
                        if (!signal.aborted)
                            stats.conditionErrors++;
                        return;
                    }
                }
                try {
                    const result = port.tryEmit(key, structuredClone(change));
                    stats.undelivered += result.unavailable + result.full;
                }
                catch {
                    stats.undelivered++;
                }
            }
        };
        bindings.add(subscription);
        return success(subscription.release);
    }
    function unbind() {
        for (const binding of bindings)
            binding.release();
    }
    async function deliver() {
        if (busy)
            return;
        busy = true;
        while (active && delivery.length) {
            const entry = delivery[0];
            for (const dest of entry.destinations) {
                if (bindings.has(dest))
                    await dest.send(entry.change);
            }
            if (!active)
                break;
            delivery.shift();
            held -= entry.bytes;
        }
        busy = false;
    }
    function drain() {
        scheduled = false;
        // Snapshot the batch so listener mutations are dispatched in a later VM step.
        const batch = queue.splice(0);
        for (const entry of batch) {
            if (!active)
                break;
            try {
                source.changed?.(structuredClone(entry.change), () => { stats.undelivered++; });
            }
            catch {
                stats.undelivered++;
            }
            for (const fn of entry.callbacks) {
                if (!listeners.has(fn))
                    continue;
                try {
                    fn(structuredClone(entry.change));
                }
                catch {
                    stats.undelivered++;
                }
            }
            if (active && entry.destinations.length && delivery.length < maxPending)
                delivery.push(entry);
            else {
                if (active && entry.destinations.length)
                    stats.undelivered++;
                held -= entry.bytes;
            }
        }
        void deliver();
    }
    function schedule() {
        if (scheduled)
            return;
        scheduled = true;
        if (source.schedule)
            source.schedule(drain);
        else
            queueMicrotask(drain);
    }
    return {
        stats, bind, unbind,
        subscribe(fn) {
            const callback = (change) => fn(change);
            listeners.add(callback);
            return () => { listeners.delete(callback); };
        },
        add(change) {
            if (!active || !(source.changed || listeners.size || bindings.size))
                return;
            const bytes = 3 * JSON.stringify(change).length;
            if (queue.length >= maxPending || held + bytes > maxBytes) {
                stats.undelivered++;
                return;
            }
            held += bytes;
            queue.push({ change, bytes, callbacks: [...listeners], destinations: [...bindings] });
            schedule();
        },
        stop() {
            active = false;
            queue.length = delivery.length = 0;
            held = 0;
            listeners.clear();
            unbind();
        }
    };
}
