import type { BoardSearchKind, NativeSearchBatch, SchoolSearchResponse, SearchBatchRequest, SearchBoardResponse, SearchCourse, SearchOutcome, SearchPage, SearchResult, SearchSource } from './types';

export const BOARD_PATHS = { notice: 'd052b8f845784c639f036b102fdc3023', material: '6972896bfe72408eb72926780e85d041' };
export function boardItems(data: SearchBoardResponse, course: SearchCourse, kind: BoardSearchKind, term: string, now = Date.now()): SearchResult[] {
    if (!Array.isArray(data?.list) || !Number.isInteger(data?.page?.totalPages)) throw new SearchRequestError(502);
    return data.list.slice(0, 100).filter(row => typeof row.title === 'string' && /^[0-9]{1,20}$/.test(String(row.boardNo)) && /^[0-9A-Za-z_-]{1,64}$/.test(String(row.masterNo))).map(row => ({
        id: JSON.stringify([term, course.courseId, kind, String(row.boardNo), String(row.masterNo)]), kind, term,
        title: row.title.slice(0, 512), courseId: course.courseId, courseName: course.courseName, publishedAt: typeof row.registDt === 'string' ? row.registDt.slice(0, 40) : '',
        sourceRef: { boardNo: String(row.boardNo), masterNo: String(row.masterNo) }, fetchedAt: now,
    }));
}
export class SearchRequestError extends Error {
    readonly status: number;
    constructor(status: number) { super('search_request_failed'); this.status = status; }
}
export function schoolItems(data: SchoolSearchResponse, term: string, now = Date.now()): SearchResult[] {
    if (!Array.isArray(data?.items) || typeof data.more !== 'boolean') throw new SearchRequestError(502);
    return data.items.slice(0, 100).filter(row => typeof row.title === 'string' && typeof row.link === 'string' && row.link.length <= 2048).map(row => ({
        id: `school:${row.link}`, kind: 'school', term, title: row.title!.slice(0, 512), publishedAt: row.createdDate,
        sourceRef: { url: row.link! }, fetchedAt: now,
    }));
}
interface SearchParameters {
    scope: string;
    term: string;
    keyword: string;
}

interface SearchBatchOptions extends SearchParameters {
    sources: SearchSource[];
    onResult: (event: SearchOutcome) => void;
}

interface PendingSource {
    source: SearchSource;
    key: string;
    promise: Promise<SearchPage>;
    resolve: (page: SearchPage) => void;
    reject: (error: unknown) => void;
    settled: boolean;
}

interface SearchCoordinatorOptions {
    now?: () => number;
    nativeBatch: NativeSearchBatch;
}

export class SearchCoordinator {
    private readonly now: () => number;
    private readonly nativeBatch: NativeSearchBatch;
    private readonly cache = new Map<string, { at: number; value: SearchPage }>();
    private readonly pending = new Map<string, Promise<SearchPage>>();
    private controller = new AbortController();
    generation = 0;

    constructor({ now = Date.now, nativeBatch }: SearchCoordinatorOptions) {
        this.now = now; this.nativeBatch = nativeBatch;
    }
    cancel() { this.controller.abort(); this.controller = new AbortController(); ++this.generation; this.pending.clear(); }
    clear() { this.cancel(); this.cache.clear(); }
    async batch({ scope, term, keyword, sources, onResult }: SearchBatchOptions) {
        const signal = this.controller.signal;
        const fresh = new Map<string, PendingSource>();
        const subscriptions = sources.map(source => {
            const key = source.kind === 'school' ? JSON.stringify([scope, term, keyword, source.page])
                : JSON.stringify([scope, term, source.courseId, source.kind, keyword, source.page]);
            const cached = this.cache.get(key);
            let promise: Promise<SearchPage>;
            if (cached && this.now() - cached.at < 60000) promise = Promise.resolve(cached.value);
            else if (this.pending.has(key)) promise = this.pending.get(key)!;
            else {
                let resolve!: PendingSource['resolve'], reject!: PendingSource['reject'];
                promise = new Promise<SearchPage>((accept, fail) => { resolve = accept; reject = fail; });
                this.pending.set(key, promise);
                fresh.set(source.id, { source, key, promise, resolve, reject, settled: false });
            }
            return promise.then(value => {
                if (!signal.aborted) onResult({ id: source.id, status: 'success', ...value });
            }, error => {
                if (!signal.aborted) onResult({ id: source.id, status: [401, 403].includes(error.status) ? 'loginRequired' : 'failed', errorStatus: error.status || 502 });
            });
        });
        if (fresh.size) {
            const body: SearchBatchRequest = { term, keyword, sources: [...fresh.values()].map(entry => entry.source) };
            void this.nativeBatch(body, signal, event => {
                if (signal.aborted) return;
                const entry = fresh.get(event.id);
                if (!entry || entry.settled) throw new SearchRequestError(502);
                entry.settled = true;
                if (event.status === 'success' && Array.isArray(event.items) && typeof event.more === 'boolean') {
                    const value = { items: event.items, more: event.more };
                    this.cache.set(entry.key, { at: this.now(), value });
                    while (this.cache.size > 20) this.cache.delete(this.cache.keys().next().value!);
                    entry.resolve(value);
                } else entry.reject(new SearchRequestError(('errorStatus' in event && event.errorStatus) || 502));
            }).catch(error => {
                for (const entry of fresh.values()) if (!entry.settled) { entry.settled = true; entry.reject(error); }
            }).finally(() => {
                for (const entry of fresh.values()) {
                    if (!entry.settled) entry.reject(new SearchRequestError(502));
                    if (this.pending.get(entry.key) === entry.promise) this.pending.delete(entry.key);
                }
            });
        }
        await Promise.allSettled(subscriptions);
    }
    async sourceRequest({ scope, term, keyword, source }: SearchParameters & { source: SearchSource }) {
        const response: { result?: SearchOutcome } = {};
        const signal = this.controller.signal;
        await this.batch({ scope, term, keyword, sources: [source], onResult: result => { response.result = result; } });
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        const { result } = response;
        if (!result || result.status !== 'success') throw new SearchRequestError(result?.errorStatus || 502);
        return { items: result.items, more: result.more };
    }
    board({ scope, term, course, kind, keyword, page = 0 }: SearchParameters & { course: SearchCourse; kind: BoardSearchKind; page?: number }) {
        return this.sourceRequest({ scope, term, keyword,
            source: { id: `${course.courseId}/${kind}`, kind, courseId: course.courseId, courseName: course.courseName, page } });
    }
    school({ scope, term, keyword, page = 0 }: SearchParameters & { page?: number }) {
        return this.sourceRequest({ scope, term, keyword, source: { id: 'school', kind: 'school', page } });
    }
}
