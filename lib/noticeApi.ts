import type { SchoolNotice } from './feedTypes';
import { isDemoSession } from './core/demoSession';

export type Notice = {
    boardId: string;
    noticeId: string;
    title: string;
    url: string;
    author: string | null;
    category: string | null;
    postedAt: string;
    modifiedAt: string | null;
    isPinned: boolean;
    hasAttachment: boolean | null;
    external: boolean;
};
export type NoticePageData = { items: Notice[]; nextCursor: string | null };

export async function readNoticeApi<T>(query: string, signal: AbortSignal): Promise<T> {
    const response = await fetch('/api/notices?' + query, { signal, credentials: 'omit' });
    if (!response.ok) throw Error('Notice request failed');
    return response.json();
}

export type FeedNoticeCategory = '' | 'academic';

export async function loadFeedNotices(category: FeedNoticeCategory, signal: AbortSignal): Promise<SchoolNotice[]> {
    if (isDemoSession()) {
        const { nativeKlasRequest } = await import('./klas/nativeTransport');
        return nativeKlasRequest<SchoolNotice[]>('/demo/PublicNotices.do', {}, { signal });
    }

    const params = new URLSearchParams({ boards: 'kw', pinned: 'first', limit: '6' });
    if (category) params.set('category', category);
    const { items } = await readNoticeApi<NoticePageData>(params.toString(), signal);
    if (!Array.isArray(items)) throw Error('Invalid school notice data');
    return items.filter(item => item?.boardId === 'kw' && /^https:\/\/www\.kw\.ac\.kr\//i.test(item.url))
        .map(({ title, url, postedAt, author }) => ({ title, link: url, createdDate: postedAt, author }));
}
