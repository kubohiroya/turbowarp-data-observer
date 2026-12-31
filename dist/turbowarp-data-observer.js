// Name: TurboWarp Data Observer
// ID: kubohiroyadataobserver
// Description: Observe structured data operations, count changes and inspect their history.
// By: Hiroya Kubo
// License: MPL-2.0

(function (Scratch) {
  'use strict';

// src/config.ts
var extensionConfig = Object.freeze({
	id: "kubohiroyadataobserver",
	slug: "turbowarp-data-observer",
	name: "TurboWarp Data Observer",
	description: "Observe structured data operations, count changes and inspect their history.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: false,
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
// src/api.ts
var success = (value) => ({
	ok: true,
	value
});
var failure = (code) => ({
	ok: false,
	code
});
// src/source.ts
function scopeFor(target, name) {
	return target.isOriginal === false ? {
		targetId: target.sprite?.clones[0]?.id ?? "",
		cloneId: target.id,
		name: name.trim()
	} : {
		targetId: target.id,
		name: name.trim()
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
	constructor(scratch, api) {
		this.scratch = scratch;
		this.api = api;
		this.errors = /* @__PURE__ */ new WeakMap();
	}
	get japanese() {
		return this.scratch.translate.language?.split("-")[0] === "ja";
	}
	getInfo() {
		return {
			id: extensionConfig.id,
			name: this.japanese ? "データ観察" : this.scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			menus: Object.fromEntries(Object.entries(block_definitions_default.menus).map(([key, menu]) => [key, Array.isArray(menu.items) ? {
				...menu,
				items: menu.items.map((value) => ({
					value,
					text: this.japanese ? labels[value] : value
				}))
			} : menu])),
			blocks: block_definitions_default.blocks.map((block) => ({
				opcode: block.opcode,
				...block.blockType === "EVENT" ? { isEdgeActivated: false } : {},
				blockType: this.scratch.BlockType[block.blockType] ?? "event",
				text: this.japanese ? block.ja : this.scratch.translate(block.text),
				arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, arg]) => [name, {
					...arg,
					type: this.scratch.ArgumentType[arg.type]
				}]))
			}))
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
		const result = this.api ? action(this.api, scope) : failure("UNAVAILABLE");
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
Object.freeze({
	formatVersion: 1,
	id: extensionConfig.id,
	unsandboxed: extensionConfig.unsandboxed ? "required" : "not-needed"
});
/** The host owns the provider and registers the extension explicitly. */
function createExtension(scratch, api) {
	return new DataObserverExtension(scratch, api);
}
// src/index.ts
if (extensionConfig.unsandboxed && !Scratch.extensions.unsandboxed) throw new Error(`${extensionConfig.name} must run unsandboxed.`);
Scratch.extensions.register(createExtension(Scratch));

})(Scratch);
