import type { PageInfo } from "./contract.js";

/** One page of a list. */
export type Page<Item> = {
    items: Item[];
    /** Where you are. `nextCursor` is null on the last page. */
    page: PageInfo;
};

/**
 * What a list method returns. Use it in one of two ways:
 *
 * ```ts
 * for await (const job of courier.listJobs()) { } // every item, page after page
 * const { items, page } = await courier.listJobs(); // one page
 * ```
 *
 * Nothing is sent until you do one of them.
 */
export class PageRequest<Item> implements Promise<Page<Item>> {
    readonly #load: (cursor?: string) => Promise<Page<Item>>;
    #first?: Promise<Page<Item>>;

    /** @internal */
    constructor(load: (cursor?: string) => Promise<Page<Item>>) {
        this.#load = load;
    }

    get [Symbol.toStringTag](): string {
        return "PageRequest";
    }

    #page(): Promise<Page<Item>> {
        this.#first ??= this.#load();
        return this.#first;
    }

    then<Done = Page<Item>, Failed = never>(
        onDone?: ((page: Page<Item>) => Done | PromiseLike<Done>) | null,
        onFailed?: ((reason: unknown) => Failed | PromiseLike<Failed>) | null,
    ): Promise<Done | Failed> {
        return this.#page().then(onDone, onFailed);
    }

    catch<Failed = never>(
        onFailed?: ((reason: unknown) => Failed | PromiseLike<Failed>) | null,
    ): Promise<Page<Item> | Failed> {
        return this.#page().catch(onFailed);
    }

    finally(onFinally?: (() => void) | null): Promise<Page<Item>> {
        return this.#page().finally(onFinally);
    }

    async *[Symbol.asyncIterator](): AsyncGenerator<Item, void, undefined> {
        let { items, page } = await this.#page();
        for (;;) {
            yield* items;
            if (!page.nextCursor) return;
            ({ items, page } = await this.#load(page.nextCursor));
        }
    }
}
