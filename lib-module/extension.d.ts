import type { ScratchApi, TurboWarpExtension } from './runtime-api.js';
import type { Observer } from './api.js';
export declare class DataObserverExtension implements TurboWarpExtension {
    private readonly scratch;
    readonly api?: Observer | undefined;
    constructor(scratch: ScratchApi, api?: Observer | undefined);
    getInfo(): {
        id: string;
        name: string;
        docsURI: string;
        blockIconURI: string;
        blocks: {
            opcode: string;
            blockType: string;
            text: string;
            arguments: {};
        }[];
    };
    hasProvider(): boolean;
}
