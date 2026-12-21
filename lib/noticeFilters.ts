export type NoticeFilters = { boards: string[]; category: string; pinned: boolean };
export const noticeFilterKey = 'klasplus.notice.filters.v1';

export function readNoticeFilters(): NoticeFilters {
    try {
        const saved = JSON.parse(localStorage.getItem(noticeFilterKey) || 'null');
        if (Array.isArray(saved?.boards) && saved.boards.every((id: unknown) => typeof id === 'string') &&
            typeof saved.category === 'string' && typeof saved.pinned === 'boolean') {
            return { boards: [...new Set<string>(saved.boards)], category: saved.category, pinned: saved.pinned };
        }
    } catch { /* Storage may be disabled in a WebView. */ }
    return { boards: ['kw'], category: '', pinned: true };
}
