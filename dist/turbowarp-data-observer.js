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
	blocks: [{
		"opcode": "hasProvider",
		"blockType": "BOOLEAN",
		"text": "Data Observer API connected?",
		"description": "Checks whether the host supplied an API provider to this instance.",
		"arguments": {}
	}]
};
// src/extension.ts
var DataObserverExtension = class {
	constructor(scratch, api) {
		this.scratch = scratch;
		this.api = api;
	}
	getInfo() {
		const japanese = this.scratch.translate.language?.split("-")[0] === "ja";
		return {
			id: extensionConfig.id,
			name: japanese ? "データ観察" : this.scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			blocks: block_definitions_default.blocks.map((block) => ({
				opcode: block.opcode,
				blockType: this.scratch.BlockType.BOOLEAN,
				text: japanese ? "データ観察 API に接続している" : this.scratch.translate(block.text),
				arguments: block.arguments
			}))
		};
	}
	hasProvider() {
		return this.api != null;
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
