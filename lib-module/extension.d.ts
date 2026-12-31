import type { ScratchApi, TurboWarpExtension } from './runtime-api.js';
import { type DataObserver, type Observer } from './api.js';
import { type Target } from './source.js';
type Args = Record<string, unknown>;
type Util = {
    thread: object;
    target: Target;
};
type Provider = Observer & Partial<Pick<DataObserver, 'names' | 'notificationStats' | 'changeFor' | 'unbind'>>;
export declare class DataObserverExtension implements TurboWarpExtension {
    private readonly scratch;
    private readonly provider?;
    private readonly errors;
    constructor(scratch: ScratchApi, provider?: (Provider | (() => Provider | undefined)) | undefined);
    get api(): Provider | undefined;
    private get japanese();
    getInfo(): {
        id: string;
        name: string;
        docsURI: string;
        blockIconURI: string;
        menus: {
            [k: string]: {
                acceptReporters: boolean;
                items: string[];
            } | {
                acceptReporters: boolean;
                items: string;
            } | {
                items: {
                    value: string;
                    text: string | undefined;
                }[];
                acceptReporters: boolean;
            };
        };
        blocks: {
            blockType: string;
            text: string;
            arguments: {
                [k: string]: any;
            };
            isEdgeActivated?: boolean;
            opcode: string;
        }[];
    };
    hasProvider(): boolean;
    names(): string[];
    lastError(_: Args, util: Util): string;
    private run;
    start(a: Args, u: Util): void;
    stop(a: Args, u: Util): void;
    clear(a: Args, u: Util): void;
    compare(a: Args, u: Util): void;
    bind(a: Args, u: Util): void;
    bindIf(a: Args, u: Util): void;
    unbind(a: Args, u: Util): void;
    active(a: Args, u: Util): boolean | "";
    count(a: Args, u: Util): number | false | "";
    stats(a: Args, u: Util): number | false | "";
    frame(a: Args, u: Util): string | number | false;
    change(a: Args, u: Util): string | number | false;
}
export {};
