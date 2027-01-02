// Name: TurboWarp Data Observer
// ID: kubohiroyadataobserver
// Description: Observe structured data operations, count changes and inspect their history.
// By: Hiroya Kubo
// License: MPL-2.0
// Unsandboxed: required

(function (Scratch) {
  'use strict';

// \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
// node_modules/.pnpm/@kubohiroya+turbowarp-runtime-adapter@0.8.1/node_modules/@kubohiroya/turbowarp-runtime-adapter/dist/extension.js
/** For a standalone script, before it registers an extension that cannot work in the sandbox. */
function requireUnsandboxed({ extensions }, { name, unsandboxed }) {
	if (unsandboxed && !extensions.unsandboxed) throw new Error(`${name} must run unsandboxed. When TurboWarp asks to load it, choose to run it without the sandbox.`);
}
var isJapanese = ({ translate }) => /^ja(?:-|$)/i.test(translate?.language ?? "");
/** `getInfo` without the menus, from `extension-config.json` and `block-definitions.json`. */
function describeExtension(scratch, config, definitions, japaneseName) {
	const japanese = isJapanese(scratch);
	const typeIn = (types, type) => types[type];
	return {
		id: config.id,
		name: japanese ? japaneseName : scratch.translate(definitions.extensionName),
		docsURI: config.docsURI,
		blockIconURI: config.blockIconURI,
		blocks: definitions.blocks.map((block) => ({
			opcode: block.opcode,
			...block.blockType === "EVENT" ? { isEdgeActivated: false } : {},
			...block.blockType === "LOOP" ? { branchCount: 1 } : {},
			blockType: typeIn(scratch.BlockType, block.blockType) ?? block.blockType.toLowerCase(),
			text: japanese ? block.ja : scratch.translate(block.text),
			arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, argument]) => [name, {
				...argument,
				type: typeIn(scratch.ArgumentType, argument.type)
			}]))
		}))
	};
}
/** Listens until the returned function is called. Does nothing without a runtime. */
function listen(runtime, listeners) {
	for (const [event, listener] of Object.entries(listeners)) runtime?.on?.(event, listener);
	return () => {
		const off = runtime?.off ?? runtime?.removeListener;
		for (const [event, listener] of Object.entries(listeners)) off?.call(runtime, event, listener);
	};
}
/**
* For `listen`: when what belongs to one run or one project ends. The VM disposes the runtime for each project, but
* keeps the extensions for the next one, so this is the time to forget and not to stop listening.
*/
var projectBoundaries = (reset) => ({
	PROJECT_STOP_ALL: reset,
	PROJECT_START: reset,
	PROJECT_LOADED: reset,
	RUNTIME_DISPOSED: reset
});
/** The two outcomes of an operation that does not throw. */
var success = (value) => ({
	ok: true,
	value
});
var failure = (code) => ({
	ok: false,
	code
});
// \0@oxc-project+runtime@0.155.0/helpers/esm/typeof.js
function _typeof(o) {
	"@babel/helpers - typeof";
	return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o) {
		return typeof o;
	} : function(o) {
		return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
	}, _typeof(o);
}
// \0@oxc-project+runtime@0.155.0/helpers/esm/toPrimitive.js
function toPrimitive(t, r) {
	if ("object" != _typeof(t) || !t) return t;
	var e = t[Symbol.toPrimitive];
	if (void 0 !== e) {
		var i = e.call(t, r || "default");
		if ("object" != _typeof(i)) return i;
		throw new TypeError("@@toPrimitive must return a primitive value.");
	}
	return ("string" === r ? String : Number)(t);
}
// \0@oxc-project+runtime@0.155.0/helpers/esm/toPropertyKey.js
function toPropertyKey(t) {
	var i = toPrimitive(t, "string");
	return "symbol" == _typeof(i) ? i : i + "";
}
// \0@oxc-project+runtime@0.155.0/helpers/esm/defineProperty.js
function _defineProperty(e, r, t) {
	return (r = toPropertyKey(r)) in e ? Object.defineProperty(e, r, {
		value: t,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[r] = t, e;
}
// node_modules/.pnpm/@kubohiroya+turbowarp-algorithm-trace@0.2.0/node_modules/@kubohiroya/turbowarp-algorithm-trace/dist/history.js
var empty = () => ({
	read: 0,
	write: 0,
	insert: 0,
	delete: 0,
	swap: 0,
	compare: 0,
	failed: 0
});
function createHistory({ limit = 1e3, capacity = 2097152 } = {}) {
	if (!Number.isSafeInteger(limit) || limit < 0 || !Number.isSafeInteger(capacity) || capacity < 0) throw new RangeError("Expected non-negative history limits");
	const frames = [];
	const counts = empty();
	let bytes = 0;
	let value;
	let imageBytes = 0;
	let dropped = 0;
	return {
		frames,
		counts,
		get dropped() {
			return dropped;
		},
		get bytes() {
			return bytes;
		},
		append(event, elapsed) {
			if (event.error || event.op === "error") counts.failed++;
			else if (Object.hasOwn(counts, event.op)) counts[event.op]++;
			if (!limit || !capacity) return;
			const diff = event.diff;
			const change = !event.error && [
				"snapshot",
				"write",
				"insert",
				"delete",
				"swap"
			].includes(event.op);
			if (change) {
				value = diff?.deleted ? void 0 : diff?.value;
				imageBytes = value === void 0 ? 0 : 3 * JSON.stringify(value).length;
				if (imageBytes > capacity) value = void 0;
			}
			const size = 192 + 3 * JSON.stringify(event).length + (change ? 0 : imageBytes);
			while (frames.length && (frames.length >= limit || bytes + size > capacity)) {
				bytes -= frames.shift().bytes;
				dropped++;
			}
			if (size > capacity) {
				dropped++;
				return;
			}
			frames.push({
				event,
				counts: { ...counts },
				elapsed,
				value,
				bytes: size
			});
			bytes += size;
		}
	};
}
// node_modules/.pnpm/@kubohiroya+turbowarp-algorithm-trace@0.2.0/node_modules/@kubohiroya/turbowarp-algorithm-trace/dist/index.js
var dist_exports = /* @__PURE__ */ __exportAll({
	TraceSession: () => TraceSession,
	createHistory: () => createHistory,
	getTraceHub: () => getTraceHub
});
function matches(filter, source) {
	return filter.targetId === source.targetId && filter.cloneId === source.cloneId && (filter.name === void 0 || filter.name === source.name);
}
function freezeTree(value) {
	if (value !== null && typeof value === "object") {
		for (const item of Object.values(value)) freezeTree(item);
		Object.freeze(value);
	}
}
var TraceSession = class {
	constructor(runId) {
		_defineProperty(this, "runId", void 0);
		_defineProperty(this, "listeners", /* @__PURE__ */ new Set());
		_defineProperty(this, "active", true);
		_defineProperty(this, "sending", false);
		_defineProperty(this, "sequence", 0);
		if (!runId) throw new Error("Trace runId is required");
		this.runId = runId;
	}
	subscribe(filter, listener) {
		if (!this.active) throw new Error("Trace session has stopped");
		const entry = {
			filter: { ...filter },
			listener
		};
		this.listeners.add(entry);
		return () => {
			this.listeners.delete(entry);
		};
	}
	hasSubscribers(target) {
		if (!this.active || this.sending) return false;
		for (const { filter } of this.listeners) if (matches(filter, target)) return true;
		return false;
	}
	emit(header, detail = () => ({})) {
		if (!this.active || this.sending || !this.listeners.size) return;
		const recipients = [...this.listeners].filter(({ filter }) => matches(filter, header));
		if (!recipients.length) return;
		this.sending = true;
		try {
			const { beforeRevision, afterRevision, diff, error } = detail();
			const event = JSON.parse(JSON.stringify({
				...header,
				beforeRevision,
				afterRevision,
				diff,
				error,
				version: 1,
				runId: this.runId,
				sequence: this.sequence + 1
			}));
			freezeTree(event);
			this.sequence++;
			for (const entry of recipients) {
				if (!this.listeners.has(entry)) continue;
				try {
					entry.listener(event);
				} catch {}
			}
		} catch {} finally {
			this.sending = false;
		}
	}
	stop() {
		this.active = false;
		this.listeners.clear();
	}
};
var key$1 = Symbol.for("@kubohiroya/turbowarp-algorithm-trace/v1");
function getTraceHub(runtime) {
	const owner = runtime;
	if (Object.prototype.hasOwnProperty.call(owner, key$1)) return owner[key$1];
	let current;
	let disposed = false;
	const stop = () => {
		current?.stop();
		current = void 0;
	};
	const hub = {
		start(runId) {
			if (disposed) throw new Error("Trace hub has been disposed");
			const next = new TraceSession(runId);
			stop();
			current = next;
			return next;
		},
		stop,
		dispose() {
			stop();
			disposed = true;
			if (owner[key$1] === hub) delete owner[key$1];
		}
	};
	Object.defineProperty(owner, key$1, {
		value: hub,
		configurable: true
	});
	return hub;
}
// src/config.ts
var extensionConfig = Object.freeze({
	id: "kubohiroyadataobserver",
	slug: "turbowarp-data-observer",
	name: "TurboWarp Data Observer",
	description: "Observe structured data operations, count changes and inspect their history.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: true,
	docsURI: "https://github.com/kubohiroya/turbowarp-data-observer#readme",
	blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiByeD0iMTIiIGZpbGw9IiMyODY2QTQiLz48ZyBzdHJva2U9IndoaXRlIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS13aWR0aD0iMyI+PHBhdGggZD0iTTUgMjRxMTktMjYgMzggMC0xOSAyNi0zOCAwWiIvPjxjaXJjbGUgY3g9IjI0IiBjeT0iMjQiIHI9IjYiLz48L2c+PC9zdmc+Cg=="
});
var block_definitions_default = {
	extensionName: "Data Observer",
	blocks: [
		{
			"opcode": "hasProvider",
			"blockType": "BOOLEAN",
			"text": "Data Observer API connected?",
			"ja": "データ観察 API に接続している",
			"arguments": {}
		},
		{
			"opcode": "start",
			"blockType": "COMMAND",
			"text": "observe [NAME] in [MODE]",
			"ja": "[NAME] の観察を [MODE] で開始する",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "A"
				},
				"MODE": {
					"type": "STRING",
					"menu": "modes",
					"defaultValue": "counts"
				}
			}
		},
		{
			"opcode": "active",
			"blockType": "BOOLEAN",
			"text": "observing [NAME]?",
			"ja": "[NAME] を観察中",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "A"
			} }
		},
		{
			"opcode": "stop",
			"blockType": "COMMAND",
			"text": "stop observing [NAME]",
			"ja": "[NAME] の観察を終了する",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "A"
			} }
		},
		{
			"opcode": "clear",
			"blockType": "COMMAND",
			"text": "clear records of [NAME]",
			"ja": "[NAME] の記録を消す",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "A"
			} }
		},
		{
			"opcode": "count",
			"blockType": "REPORTER",
			"text": "[OP] count of [NAME]",
			"ja": "[NAME] の [OP] 回数",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "A"
				},
				"OP": {
					"type": "STRING",
					"menu": "operations",
					"defaultValue": "read"
				}
			}
		},
		{
			"opcode": "compare",
			"blockType": "COMMAND",
			"text": "record a comparison of [NAME]",
			"ja": "[NAME] の比較を1回記録する",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "A"
			} }
		},
		{
			"opcode": "stats",
			"blockType": "REPORTER",
			"text": "[STAT] of [NAME]",
			"ja": "[NAME] の [STAT]",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "A"
				},
				"STAT": {
					"type": "STRING",
					"menu": "statistics",
					"defaultValue": "retained"
				}
			}
		},
		{
			"opcode": "frame",
			"blockType": "REPORTER",
			"text": "[FIELD] of frame [INDEX] of [NAME]",
			"ja": "[NAME] の履歴 [INDEX] 番の [FIELD]",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "A"
				},
				"INDEX": {
					"type": "NUMBER",
					"defaultValue": 1
				},
				"FIELD": {
					"type": "STRING",
					"menu": "frameFields",
					"defaultValue": "sequence"
				}
			}
		},
		{
			"opcode": "whenChanged",
			"blockType": "EVENT",
			"text": "when [NAME] changes",
			"ja": "データ [NAME] が変わったとき",
			"arguments": { "NAME": {
				"type": "STRING",
				"menu": "names",
				"defaultValue": "A"
			} }
		},
		{
			"opcode": "change",
			"blockType": "REPORTER",
			"text": "[CHANGE] of this change",
			"ja": "その変更の [CHANGE]",
			"arguments": { "CHANGE": {
				"type": "STRING",
				"menu": "changeFields",
				"defaultValue": "sequence"
			} }
		},
		{
			"opcode": "bind",
			"blockType": "COMMAND",
			"text": "notify [EVENT] on changes to [NAME]",
			"ja": "[NAME] の変更を [EVENT] に通知する",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "A"
				},
				"EVENT": {
					"type": "STRING",
					"defaultValue": "updated"
				}
			}
		},
		{
			"opcode": "bindIf",
			"blockType": "COMMAND",
			"text": "notify [EVENT] on changes to [NAME] if [FN]",
			"ja": "[NAME] の変更が [FN] を満たしたら [EVENT] に通知する",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "A"
				},
				"FN": {
					"type": "STRING",
					"defaultValue": "test"
				},
				"EVENT": {
					"type": "STRING",
					"defaultValue": "updated"
				}
			}
		},
		{
			"opcode": "unbind",
			"blockType": "COMMAND",
			"text": "unbind notifications of [NAME]",
			"ja": "[NAME] の通知を解除する",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "A"
			} }
		},
		{
			"opcode": "lastError",
			"blockType": "REPORTER",
			"text": "last observation error",
			"ja": "直前の観察エラー",
			"arguments": {}
		}
	],
	menus: {
		"modes": {
			"acceptReporters": false,
			"items": ["counts", "history"]
		},
		"operations": {
			"acceptReporters": false,
			"items": [
				"read",
				"write",
				"insert",
				"delete",
				"swap",
				"compare",
				"failed"
			]
		},
		"statistics": {
			"acceptReporters": false,
			"items": [
				"retained",
				"dropped",
				"lastSequence",
				"undelivered",
				"conditionErrors"
			]
		},
		"frameFields": {
			"acceptReporters": false,
			"items": [
				"sequence",
				"op",
				"path",
				"json",
				"error"
			]
		},
		"changeFields": {
			"acceptReporters": false,
			"items": [
				"sequence",
				"op",
				"path",
				"before",
				"after",
				"beforeRevision",
				"afterRevision"
			]
		},
		"names": {
			"acceptReporters": false,
			"items": "names"
		}
	}
};
// node_modules/.pnpm/@kubohiroya+turbowarp-runtime-adapter@0.8.1/node_modules/@kubohiroya/turbowarp-runtime-adapter/dist/ports.js
var FUNCTION_CALLS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/function-calls/v1");
/** Undefined when Named Functions is missing or too old to report failure and cancellation. */
function functionsOf(runtime) {
	const port = runtime && Reflect.get(runtime, FUNCTION_CALLS_PORT);
	return typeof port?.callResult === "function" ? port : void 0;
}
/** Calls a function as a script of the target would. Never rejects. */
function callFunction(runtime, callee, args, targetId, options) {
	return functionsOf(runtime)?.callResult(callee, args, targetId, options) ?? Promise.resolve(failure("UNAVAILABLE"));
}
/** The sprite or stage whose blocks a target runs. Undefined for a clone whose original is gone. */
function originalOf(target) {
	if (target.isOriginal !== false) return target;
	const first = target.sprite?.clones?.[0];
	return first?.isOriginal === false ? void 0 : first;
}
// src/changes.ts
/** Every queued delivery remembers the listeners that existed at commit time. */
function changes(scope, source, maxPending, maxBytes) {
	const listeners = /* @__PURE__ */ new Set();
	const bindings = /* @__PURE__ */ new Set();
	const stats = {
		undelivered: 0,
		conditionErrors: 0
	};
	const queue = [];
	let held = 0;
	let busy = false;
	let scheduled = false;
	const delivery = [];
	let active = true;
	function bind(event, predicate) {
		if (!active) return failure("NOT_ACTIVE");
		for (const existing of bindings) if (!existing.current()) existing.release();
		const port = source.events?.(scope);
		if (!port || predicate !== void 0 && !source.evaluate) return failure("UNAVAILABLE");
		const id = JSON.stringify([event, predicate]);
		const previous = [...bindings].find((b) => b.id === id);
		if (previous) return success(previous.release);
		const key = {};
		const attached = port.bind(key, event);
		if (!attached.ok) return attached;
		const controller = new AbortController();
		function ready() {
			if (controller.signal.aborted) return false;
			if (subscription.current()) return true;
			stats.undelivered++;
			subscription.release();
			return false;
		}
		const subscription = {
			id,
			current: () => port.isCurrent?.() ?? true,
			release() {
				if (!bindings.delete(subscription)) return;
				controller.abort();
				attached.value();
			},
			async send(change) {
				const { signal } = controller;
				if (!ready()) return;
				if (predicate !== void 0) try {
					const result = await source.evaluate(scope, predicate, structuredClone(change), signal);
					if (!ready()) return;
					if (!result.ok || typeof result.value !== "boolean") {
						stats.conditionErrors++;
						return;
					}
					if (!result.value) return;
				} catch {
					if (!signal.aborted) stats.conditionErrors++;
					return;
				}
				try {
					const result = port.tryEmit(key, structuredClone(change));
					stats.undelivered += result.unavailable + result.full;
				} catch {
					stats.undelivered++;
				}
			}
		};
		bindings.add(subscription);
		return success(subscription.release);
	}
	function unbind() {
		for (const binding of bindings) binding.release();
	}
	async function deliver() {
		if (busy) return;
		busy = true;
		while (active && delivery.length) {
			const entry = delivery[0];
			for (const dest of entry.destinations) if (bindings.has(dest)) await dest.send(entry.change);
			if (!active) break;
			delivery.shift();
			held -= entry.bytes;
		}
		busy = false;
	}
	function drain() {
		scheduled = false;
		const batch = queue.splice(0);
		for (const entry of batch) {
			if (!active) break;
			try {
				source.changed?.(structuredClone(entry.change), () => {
					stats.undelivered++;
				});
			} catch {
				stats.undelivered++;
			}
			for (const fn of entry.callbacks) {
				if (!listeners.has(fn)) continue;
				try {
					fn(structuredClone(entry.change));
				} catch {
					stats.undelivered++;
				}
			}
			if (active && entry.destinations.length && delivery.length < maxPending) delivery.push(entry);
			else {
				if (active && entry.destinations.length) stats.undelivered++;
				held -= entry.bytes;
			}
		}
		deliver();
	}
	function schedule() {
		if (scheduled) return;
		scheduled = true;
		if (source.schedule) source.schedule(drain);
		else queueMicrotask(drain);
	}
	return {
		stats,
		bind,
		unbind,
		subscribe(fn) {
			const callback = (change) => fn(change);
			listeners.add(callback);
			return () => {
				listeners.delete(callback);
			};
		},
		add(change) {
			if (!active || !(source.changed || listeners.size || bindings.size)) return;
			const bytes = 3 * JSON.stringify(change).length;
			if (queue.length >= maxPending || held + bytes > maxBytes) {
				stats.undelivered++;
				return;
			}
			held += bytes;
			queue.push({
				change,
				bytes,
				callbacks: [...listeners],
				destinations: [...bindings]
			});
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
// src/sessions.ts
var key = (s) => JSON.stringify([
	s.targetId,
	s.cloneId ?? null,
	s.name
]);
/** One owner per VM. Never reset the shared editor trace hub. */
function createObserver(engine, source, limits = {}) {
	const { frames = 1e3, bytes = 2097152, totalBytes = 16777216, sessions = 32, pending = 64, pendingBytes = 2097152 } = limits;
	for (const value of [
		frames,
		bytes,
		totalBytes,
		sessions,
		pending,
		pendingBytes
	]) if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("Invalid observation limit");
	let generation = 0;
	let disposed = false;
	const store = /* @__PURE__ */ new Map();
	function make(scope, history) {
		const trace = new engine.TraceSession("observer-" + ++generation);
		const log = engine.createHistory({
			limit: history ? frames : 0,
			capacity: history ? bytes : 0
		});
		const notifications = changes(scope, source, pending, pendingBytes);
		let lastSequence = 0;
		let current;
		let revision;
		let detach;
		let active = true;
		const startTime = Date.now();
		trace.subscribe(scope, (event) => {
			if (!active) return;
			lastSequence = event.sequence;
			const diff = event.diff;
			const mutation = !event.error && [
				"write",
				"insert",
				"swap",
				"delete"
			].includes(event.op);
			const changed = mutation && event.beforeRevision !== event.afterRevision;
			const before = revision === event.beforeRevision ? current : void 0;
			if (event.op === "snapshot" || changed) {
				current = diff?.deleted ? void 0 : diff?.value;
				revision = event.afterRevision;
			}
			const record = mutation && !changed && !diff?.deleted ? {
				...event,
				diff: {
					...diff,
					value: current
				}
			} : event;
			log.append(record, Date.now() - startTime);
			if (changed) {
				const update = {
					...scope,
					op: event.op,
					path: event.path ?? "$",
					sequence: lastSequence
				};
				if (event.beforeRevision !== void 0) update.beforeRevision = event.beforeRevision;
				if (event.afterRevision !== void 0) update.afterRevision = event.afterRevision;
				if (before !== void 0) update.before = before;
				if (current !== void 0) update.after = current;
				notifications.add(update);
			}
			if ((changed || event.op === "snapshot") && current !== void 0 && 3 * JSON.stringify(current).length > pendingBytes) current = void 0;
		});
		return {
			scope,
			history,
			trace,
			log,
			notifications,
			get lastSequence() {
				return lastSequence;
			},
			get active() {
				return active;
			},
			connect() {
				detach = source.observe(scope, trace);
				return !!detach;
			},
			stop() {
				if (!active) return;
				active = false;
				notifications.stop();
				trace.stop();
				detach?.();
				detach = void 0;
				current = void 0;
			}
		};
	}
	function remove(token) {
		store.get(token)?.stop();
		store.delete(token);
	}
	function reset() {
		for (const token of store.keys()) remove(token);
	}
	return {
		start(scope, mode = "counts") {
			if (disposed) return failure("UNAVAILABLE");
			if (!scope.name.trim() || !scope.targetId || scope.name !== scope.name.trim()) return failure("INVALID_SCOPE");
			if (mode !== "history" && mode !== "counts") return failure("INVALID_MODE");
			const token = key(scope);
			const old = store.get(token);
			if (old?.active) return failure("ALREADY_ACTIVE");
			if (!old && store.size >= sessions) return failure("LIMIT");
			const reserved = [...store.values()].filter((s) => s !== old && s.history).length;
			if (mode === "history" && (reserved + 1) * bytes > totalBytes) return failure("LIMIT");
			const next = make({ ...scope }, mode === "history");
			try {
				if (next.connect()) {
					store.set(token, next);
					return success(void 0);
				}
			} catch {}
			next.stop();
			return failure("UNAVAILABLE");
		},
		compare(scope) {
			const session = store.get(key(scope));
			if (!session?.active) return failure("NOT_ACTIVE");
			session.trace.emit({
				...scope,
				op: "compare",
				threadId: "explicit",
				path: "$"
			});
			return success(void 0);
		},
		stats(scope) {
			const session = store.get(key(scope));
			if (!session) return failure("NOT_FOUND");
			const { active, log, lastSequence } = session;
			return success({
				active,
				counts: { ...log.counts },
				retained: log.frames.length,
				dropped: log.dropped,
				lastSequence
			});
		},
		notificationStats(scope) {
			const session = store.get(key(scope));
			return session ? success({ ...session.notifications.stats }) : failure("NOT_FOUND");
		},
		frame(scope, index) {
			const session = store.get(key(scope));
			if (!session) return failure("NOT_FOUND");
			if (!session.history) return failure("NO_HISTORY");
			if (!Number.isSafeInteger(index) || index < 1 || index > session.log.frames.length) return failure("OUT_OF_RANGE");
			return success(structuredClone(session.log.frames[index - 1]));
		},
		bindChange(scope, event, predicate) {
			const session = store.get(key(scope));
			if (!session?.active) return failure("NOT_ACTIVE");
			try {
				return session.notifications.bind(event, predicate);
			} catch {
				return failure("UNAVAILABLE");
			}
		},
		unbind(scope) {
			const session = store.get(key(scope));
			if (!session?.active) return failure("NOT_ACTIVE");
			session.notifications.unbind();
			return success(void 0);
		},
		onChange(scope, fn) {
			const session = store.get(key(scope));
			return session?.active ? session.notifications.subscribe(fn) : () => {};
		},
		stop(scope) {
			const session = store.get(key(scope));
			if (!session?.active) return failure("NOT_ACTIVE");
			session.stop();
			return success(void 0);
		},
		clear(scope) {
			remove(key(scope));
			return success(void 0);
		},
		removeTarget(id) {
			for (const [token, { scope }] of store) if (scope.targetId === id || scope.cloneId === id) remove(token);
		},
		reset,
		dispose() {
			disposed = true;
			reset();
		}
	};
}
// src/source.ts
var dataKey = Symbol.for("@kubohiroya/turbowarp-structured-data/data/v1");
var registryKey = Symbol.for("@kubohiroya/turbowarp-named-data/registry");
var eventsKey = Symbol.for("@kubohiroya/turbowarp-events/events/v1");
function scopeFor(target, name) {
	return target.isOriginal === false ? {
		targetId: originalOf(target)?.id ?? "",
		cloneId: target.id,
		name: name.trim()
	} : {
		targetId: target.id,
		name: name.trim()
	};
}
/** Use an independent trace per name. The host owns the provider and the editor panel. */
function createScratchObserver(engine, runtime, structured, limits) {
	const scheduled = /* @__PURE__ */ new Set();
	let contexts = /* @__PURE__ */ new WeakMap();
	function find(scope) {
		const target = runtime.targets.find((t) => t.id === (scope.cloneId ?? scope.targetId));
		if (!target) return;
		const actual = scopeFor(target, scope.name);
		if (actual.targetId === scope.targetId && actual.cloneId === scope.cloneId) return target;
	}
	function candidates(target) {
		return (Reflect.get(runtime, registryKey)?.listObservationCandidates?.("target", { target }) ?? structured.listObservationCandidates?.(target) ?? []).filter((c) => c.reference.namespace === "structured" && c.reference.kind === "structured" && c.reference.scope === "target");
	}
	const api = createObserver(engine, {
		observe(scope, sink) {
			const target = find(scope);
			if (!target) return;
			const known = candidates(target).find((c) => c.reference.name === scope.name);
			if (known && !known.observable) return;
			let revision;
			return structured.observe(target, scope, {
				hasSubscribers: (name) => sink.hasSubscribers(name),
				emit(header, detail) {
					if (!sink.hasSubscribers(header)) return;
					const record = detail();
					const next = record.afterRevision;
					if (!record.error && next !== void 0 && next !== revision && next === record.beforeRevision) {
						const port = Reflect.get(runtime, dataKey);
						if (port?.read) try {
							const value = structuredClone(port.read(target, scope.name));
							sink.emit({
								...header,
								op: "snapshot",
								path: "$"
							}, () => ({
								afterRevision: next,
								diff: { value }
							}));
						} catch {
							sink.emit(header, () => record);
							return;
						}
					}
					if (!record.error) revision = next;
					sink.emit(header, () => record);
				}
			});
		},
		schedule(fn) {
			scheduled.add(fn);
		},
		events(scope) {
			const target = find(scope);
			const port = Reflect.get(runtime, eventsKey);
			if (!target || !port) return;
			const emitter = port.forTarget(target);
			return {
				isCurrent: () => Reflect.get(runtime, eventsKey) === port && find(scope) === target,
				bind: (key, event) => emitter.bind(key, event),
				tryEmit: (key, data) => emitter.tryEmit(key, data)
			};
		},
		async evaluate(scope, fn, change, signal) {
			const target = find(scope);
			if (!target) return failure("UNAVAILABLE");
			const result = await callFunction(runtime, fn, [change], target.id, { signal });
			return find(scope) === target ? result : failure("CANCELLED");
		},
		changed(change, missed) {
			const target = find(change);
			if (!target) return;
			const opcode = extensionConfig.id + "_whenChanged";
			const engine = runtime.getThreadExecutionPort?.();
			const matching = [];
			let ambiguous = false;
			if (target.blocks) {
				for (const id of target.blocks.getScripts()) {
					const block = target.blocks.getBlock(id);
					if (block?.opcode !== opcode) continue;
					const name = block.fields?.NAME?.value;
					if (name === change.name) matching.push(id);
					else if (typeof name === "string" && name.toUpperCase() === change.name.toUpperCase()) ambiguous = true;
				}
				if (!matching.length) return;
				if (engine) {
					for (const id of matching) try {
						contexts.set(engine.startScript(id, target), change);
					} catch {
						missed?.();
					}
					return;
				}
			}
			const threads = ambiguous ? [] : runtime.startHats?.(opcode, { NAME: change.name }, target) ?? [];
			for (const thread of threads) contexts.set(thread, change);
			for (let i = threads.length; i < matching.length; i++) missed?.();
		}
	}, limits);
	function reset() {
		scheduled.clear();
		contexts = /* @__PURE__ */ new WeakMap();
		api.reset();
	}
	function step() {
		const batch = [...scheduled];
		scheduled.clear();
		for (const fn of batch) fn();
	}
	function remove(target) {
		if (target) api.removeTarget(target.id);
	}
	const stop = listen(runtime, {
		...projectBoundaries(reset),
		BEFORE_EXECUTE: step,
		targetWasRemoved: remove
	});
	function dispose() {
		stop();
		reset();
		api.dispose();
	}
	return {
		...api,
		reset,
		dispose,
		changeFor(thread) {
			const change = contexts.get(thread);
			return change && structuredClone(change);
		},
		names() {
			const target = runtime.getEditingTarget?.();
			return target ? candidates(target).filter((c) => c.observable).map((c) => c.reference.name) : [];
		}
	};
}
// src/extension.ts
var labels = {
	counts: "回数のみ",
	history: "履歴付き",
	read: "読み取り",
	write: "書き込み",
	insert: "挿入",
	delete: "削除",
	swap: "交換",
	compare: "比較",
	failed: "失敗",
	retained: "保持数",
	dropped: "履歴破棄数",
	lastSequence: "最後の通し番号",
	undelivered: "未配信数",
	conditionErrors: "条件エラー数",
	sequence: "通し番号",
	op: "操作",
	path: "パス",
	json: "操作後の JSON",
	error: "失敗コード",
	before: "変更前の JSON",
	after: "変更後の JSON",
	beforeRevision: "変更前の版",
	afterRevision: "変更後の版"
};
function json(value) {
	return value === void 0 ? failure("NO_VALUE") : success(JSON.stringify(value));
}
var DataObserverExtension = class {
	constructor(scratch, provider) {
		this.scratch = scratch;
		this.provider = provider;
		this.errors = /* @__PURE__ */ new WeakMap();
	}
	get api() {
		return typeof this.provider === "function" ? this.provider() : this.provider;
	}
	get japanese() {
		return isJapanese(this.scratch);
	}
	getInfo() {
		return {
			...describeExtension(this.scratch, extensionConfig, block_definitions_default, "データ観察"),
			menus: Object.fromEntries(Object.entries(block_definitions_default.menus).map(([key, menu]) => [key, Array.isArray(menu.items) ? {
				...menu,
				items: menu.items.map((value) => ({
					value,
					text: this.japanese ? labels[value] : value
				}))
			} : menu]))
		};
	}
	hasProvider() {
		return this.api != null;
	}
	names() {
		const names = this.api?.names?.();
		return names?.length ? [...names] : ["A"];
	}
	lastError(_, util) {
		return this.errors.get(util.thread) ?? "";
	}
	run(args, util, action, fallback = "") {
		const scope = scopeFor(util.target, String(args.NAME ?? ""));
		const api = this.api;
		const result = api ? action(api, scope) : failure("UNAVAILABLE");
		if (result.ok) {
			this.errors.delete(util.thread);
			return result.value;
		}
		this.errors.set(util.thread, result.code);
		return fallback;
	}
	start(a, u) {
		this.run(a, u, (p, s) => p.start(s, a.MODE === "history" ? "history" : "counts"));
	}
	stop(a, u) {
		this.run(a, u, (p, s) => p.stop(s));
	}
	clear(a, u) {
		this.run(a, u, (p, s) => p.clear(s));
	}
	compare(a, u) {
		this.run(a, u, (p, s) => p.compare(s));
	}
	bind(a, u) {
		this.run(a, u, (p, s) => p.bindChange(s, a.EVENT));
	}
	bindIf(a, u) {
		this.run(a, u, (p, s) => p.bindChange(s, a.EVENT, a.FN));
	}
	unbind(a, u) {
		this.run(a, u, (p, s) => p.unbind?.(s) ?? failure("UNAVAILABLE"));
	}
	active(a, u) {
		return this.run(a, u, (p, s) => {
			const result = p.stats(s);
			return result.ok ? success(result.value.active) : result.code === "NOT_FOUND" ? success(false) : result;
		}, false);
	}
	count(a, u) {
		return this.run(a, u, (p, s) => {
			const result = p.stats(s);
			if (!result.ok) return result;
			const op = String(a.OP);
			return Object.hasOwn(result.value.counts, op) ? success(result.value.counts[op]) : failure("INVALID_FIELD");
		});
	}
	stats(a, u) {
		return this.run(a, u, (p, s) => {
			if (a.STAT === "undelivered" || a.STAT === "conditionErrors") {
				const result = p.notificationStats?.(s);
				return result?.ok ? success(result.value[a.STAT]) : result ?? failure("UNAVAILABLE");
			}
			const result = p.stats(s);
			if (!result.ok) return result;
			if (a.STAT === "retained" || a.STAT === "dropped" || a.STAT === "lastSequence") return success(result.value[a.STAT]);
			return failure("INVALID_FIELD");
		});
	}
	frame(a, u) {
		return this.run(a, u, (p, s) => {
			const result = p.frame(s, Number(a.INDEX));
			if (!result.ok) return result;
			const { event, value } = result.value;
			switch (a.FIELD) {
				case "sequence": return success(event.sequence);
				case "op": return success(event.op);
				case "path": return success(event.path ?? "");
				case "error": return success(event.error?.code ?? "");
				case "json": return json(value);
				default: return failure("INVALID_FIELD");
			}
		});
	}
	change(a, u) {
		return this.run(a, u, (p) => {
			const change = p.changeFor?.(u.thread);
			if (!change) return failure("NO_CHANGE");
			switch (a.CHANGE) {
				case "before":
				case "after": return json(change[a.CHANGE]);
				case "op":
				case "path":
				case "sequence": return success(change[a.CHANGE]);
				case "beforeRevision":
				case "afterRevision": return success(change[a.CHANGE] ?? "");
				default: return failure("INVALID_FIELD");
			}
		});
	}
};
// src/standalone.ts
var structuredId = "kubohiroyastructureddata";
function sourceFor(manager) {
	try {
		const port = manager?.getExtensionServicePort?.();
		if (port?.version !== 1) return;
		let service;
		if (port.getById !== void 0) service = port.getById(structuredId);
		else {
			const name = manager?._loadedExtensions?.get(structuredId);
			if (typeof name !== "string" || !/^unsandboxed\.[0-9]+\.kubohiroyastructureddata$/.test(name)) return;
			service = port.get(name);
		}
		if (typeof service?.observe === "function") return service;
	} catch {
		return;
	}
}
function standalone(scratch) {
	const vm = scratch.extensions.unsandboxed && scratch.vm;
	let source;
	let observer;
	let disposed = false;
	function disconnect() {
		if (observer && vm) (vm.runtime.off ?? vm.runtime.removeListener)?.call(vm.runtime, "BEFORE_EXECUTE", activeSource);
		observer?.dispose();
		observer = void 0;
		source = void 0;
	}
	function activeSource() {
		const next = !disposed && vm ? sourceFor(vm.extensionManager) : void 0;
		if (source !== next) disconnect();
		return next;
	}
	function current() {
		if (disposed || !vm) return;
		const next = activeSource();
		if (!observer && next) {
			vm.runtime.on("BEFORE_EXECUTE", activeSource);
			observer = createScratchObserver(dist_exports, vm.runtime, next);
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
// src/index.ts
requireUnsandboxed(Scratch, extensionConfig);
Scratch.extensions.register(standalone(Scratch));

})(Scratch);
