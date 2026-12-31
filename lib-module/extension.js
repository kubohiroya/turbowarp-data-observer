import { extensionConfig } from './config.js';
import definitions from './block-definitions.json' with { type: 'json' };
export class DataObserverExtension {
    constructor(scratch, api) {
        this.scratch = scratch;
        this.api = api;
    }
    getInfo() {
        const japanese = this.scratch.translate.language?.split('-')[0] === 'ja';
        return {
            id: extensionConfig.id,
            name: japanese ? 'データ観察' : this.scratch.translate(definitions.extensionName),
            docsURI: extensionConfig.docsURI,
            blockIconURI: extensionConfig.blockIconURI,
            blocks: definitions.blocks.map(block => ({
                opcode: block.opcode,
                blockType: this.scratch.BlockType.BOOLEAN,
                text: japanese ? 'データ観察 API に接続している' : this.scratch.translate(block.text),
                arguments: block.arguments
            }))
        };
    }
    hasProvider() {
        return this.api != null;
    }
}
