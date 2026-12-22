import { useEffect, useRef, useState } from 'react';
import IonIcon from '@reacticons/ionicons';
import toast, { Toaster } from 'react-hot-toast';
import Header, { openNoticeSettings } from '../components/common/header';
import { useNativeBottomSheet } from '../lib/core/useNativeBottomSheet';
import BottomSheet from '../components/common/BottomSheet';
import { SkeletonLayouts } from '../components/common/Skeleton';
import { getHomeTab } from '../lib/core/homeTabs';
import { isDemoSession } from '../lib/core/demoSession';
import KlasNativeBridge from '../lib/core/klasNativeBridge';
import { noticeFilterKey, readNoticeFilters } from '../lib/noticeFilters';
import { readNoticeApi, type Notice, type NoticePageData } from '../lib/noticeApi';
import styles from '../styles/Notice.module.css';

const groups = { main: '학교', college: '단과대학', department: '학과' };
type Board = {
    boardId: string;
    name: string;
    kind: keyof typeof groups;
    categories: { key: string; name: string }[];
};
async function openNotice(item: Notice, tab: boolean) {
    try {
        const url = new URL(item.url);
        if (!['https:', 'http:'].includes(url.protocol)) throw Error();
        if (tab && (item.external || !/(^|\.)kw\.ac\.kr$/.test(url.hostname))) {
            await KlasNativeBridge.openExternalPage(url.href);
        } else {
            await KlasNativeBridge.openPage(url.href);
        }
    } catch {
        toast.error('공지를 열지 못했어요.');
    }
}

function Results({ query, boards, tab }: {
    query: string; boards: Board[]; tab: boolean;
}) {
    const [items, setItems] = useState<Notice[]>([]);
    const [cursor, setCursor] = useState('');
    const [next, setNext] = useState<string | null>(null);
    const [retry, setRetry] = useState(0);
    const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
    const sentinel = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const controller = new AbortController();
        const params = new URLSearchParams(query);
        if (cursor) params.set('cursor', cursor);
        setStatus('loading');
        readNoticeApi<NoticePageData>(params.toString(), controller.signal).then(page => {
            if (controller.signal.aborted) return;
            if (!Array.isArray(page.items)) throw Error();
            setItems(previous => {
                const unique = new Map(previous.map(item => [item.boardId + ':' + item.noticeId, item]));
                for (const item of page.items) unique.set(item.boardId + ':' + item.noticeId, item);
                // Preserve API cursor order: pinned first when requested, then modifiedAt ?? postedAt descending.
                return [...unique.values()];
            });
            setNext(page.nextCursor === cursor ? null : page.nextCursor);
            setStatus('ready');
        }).catch(() => {
            if (!controller.signal.aborted) setStatus('error');
        });
        return () => controller.abort();
    }, [query, cursor, retry]);

    useEffect(() => {
        if (!next || !sentinel.current || status !== 'ready' || !window.IntersectionObserver) return;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) setCursor(next);
        }, { rootMargin: '320px' });
        observer.observe(sentinel.current);
        return () => observer.disconnect();
    }, [next, status]);

    return <>
        <div aria-busy={status === 'loading'}>
            {items.map(item => {
                const board = boards.find(b => b.boardId === item.boardId);
                const updated = item.modifiedAt && item.modifiedAt !== item.postedAt;
                return <button className={styles.row} key={item.boardId + ':' + item.noticeId}
                    onClick={() => openNotice(item, tab)}>
                    <span className={styles.source} data-school={item.boardId === 'kw'}>
                        {board?.kind === 'main' || item.boardId === 'kw'
                            ? ['전체 공지', item.category].filter(Boolean).join(' · ')
                            : board?.name || '게시판 공지'}
                        {item.isPinned && <svg className={styles.pin} viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="고정">
                            <path d="M6 2h12v2h-2v7l3 3v2h-6v5l-1 2-1-2v-5H5v-2l3-3V4H6z" />
                        </svg>}
                        {item.external && <IonIcon name="open-outline" aria-label="외부 사이트" />}
                    </span>
                    <strong>
                        {item.title}
                    </strong>
                    <span className={styles.meta}>
                        {item.author && item.author !== board?.name && <span>{item.author}</span>}
                        <time>{(item.modifiedAt || item.postedAt).replaceAll('-', '.')}{updated && ' 수정'}</time>
                        {item.hasAttachment && <IonIcon name="attach-outline" aria-label="첨부 파일" />}
                    </span>
                </button>;
            })}
        </div>
        {status === 'loading' && (!items.length ? <SkeletonLayouts.NoticeList /> : <p role="status">불러오는 중…</p>)}
        {status === 'error' && <div className={styles.empty} role="alert">공지를 불러오지 못했어요.
            <button onClick={() => setRetry(n => n + 1)}>다시 시도</button>
        </div>}
        {status === 'ready' && !items.length && <div className={styles.empty} role="status">
            <IonIcon name="search-outline" />
            <strong>{new URLSearchParams(query).has('q') ? '검색 결과가 없어요' : '조건에 맞는 공지가 없어요'}</strong>
            검색어나 게시판을 바꿔 보세요.
        </div>}
        {status === 'ready' && next && <button className={styles.more} ref={sentinel} onClick={() => setCursor(next)}>더 보기</button>}
    </>;
}

export default function NoticePage() {
    const tab = !!getHomeTab('/notice');
    const [boards, setBoards] = useState<Board[]>([]);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [filters, setFilters] = useState(readNoticeFilters);
    const [draft, setDraft] = useState<string[] | null>(null);
    const [categoryOpen, setCategoryOpen] = useState(false);
    const { boards: selected, pinned, category } = filters;

    useEffect(() => {
        try { localStorage.setItem(noticeFilterKey, JSON.stringify(filters)); }
        catch { /* Keep in-memory filters if storage is unavailable. */ }
    }, [filters]);

    const [input, setInput] = useState('');
    const [keyword, setKeyword] = useState('');
    const [composing, setComposing] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        setFailed(false);
        readNoticeApi<{ boards: Board[] }>('resource=boards', controller.signal).then(data => {
            if (!data.boards?.length) throw Error();
            setBoards(data.boards.sort((a, b) => a.name.localeCompare(b.name, 'ko')));
            setFilters(previous => {
                const ids = previous.boards.filter(id => data.boards.some(b => b.boardId === id));
                const only = ids.length === 1 && data.boards.find(b => b.boardId === ids[0]);
                const valid = only && only.kind === 'main' && only.categories.some(c => c.key === previous.category);
                return { ...previous, boards: ids, category: valid ? previous.category : '' };
            });
        }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
        return () => controller.abort();
    }, [attempt]);

    useEffect(() => {
        if (composing) return;
        const timer = setTimeout(() => setKeyword(input.trim()), input.trim() ? 320 : 0);
        return () => clearTimeout(timer);
    }, [input, composing]);

    const length = keyword.normalize('NFKC').toLowerCase().replace(/\s/g, '').length;
    useNativeBottomSheet(draft !== null || categoryOpen, () => {
        setDraft(null);
        setCategoryOpen(false);
    });

    const first = boards.find(b => b.boardId === selected[0]);
    const firstName = first?.name || (selected[0] === 'kw' ? '전체 공지' : '');
    let boardLabel = '모든 게시판';
    if (selected.length === 1) {
        boardLabel = firstName || '게시판 선택';
    } else if (selected.length > 1) {
        boardLabel = firstName ? `${firstName} 외 ${selected.length - 1}개` : `${selected.length}개 게시판`;
    }
    const canCategorize = selected.length === 1 && first?.kind === 'main' && !keyword && !input.trim();
    const categories = first?.kind === 'main' ? first.categories : [];

    function applyBoards() {
        if (!draft) return;
        const ids = draft.length === boards.length ? [] : draft;
        setFilters({ boards: ids, pinned, category: ids.length === 1 && ids[0] === 'kw' ? category : '' });
        setDraft(null);
    }

    const params = new URLSearchParams();
    if (keyword) params.set('q', keyword);
    if (selected.length) params.set('boards', selected.join(','));
    if (category && !keyword) params.set('category', category);
    if (pinned) params.set('pinned', 'first');
    const query = params.toString();
    return <main className={styles.page} data-standalone={!tab}>
        {tab ? <Header title={<h2>공지</h2>} /> : <Toaster />}
        <form className={styles.search} role="search" onSubmit={event => {
            event.preventDefault();
            if (composing) return;
            setKeyword(input.trim());
            event.currentTarget.querySelector('input')?.blur();
        }}>
            <IonIcon name="search-outline" />
            <input aria-label="공지 검색" placeholder="제목이나 작성 부서 검색" enterKeyHint="search"
                value={input} maxLength={100} onChange={event => setInput(event.target.value)}
                onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} />
            {input && <button type="button" aria-label="검색어 지우기" onClick={() => { setInput(''); setKeyword(''); }}>
                <IonIcon name="close-circle" />
            </button>}
        </form>
        {tab && !isDemoSession() && keyword && keyword === input.trim() &&
            <button className={styles.subscribe} onClick={() => length >= 2 && length <= 20
                ? openNoticeSettings(keyword) : toast('공백을 빼고 2~20자로 검색해 주세요.')}>
                <IonIcon name="notifications-outline" />이 키워드로 알림 받기<IonIcon name="chevron-forward" />
            </button>}
        <div className={styles.toolbar}>
            <div className={styles.filters}>
                <button aria-haspopup="dialog" aria-expanded={draft !== null}
                    disabled={!boards.length} onClick={() => setDraft(selected)}>
                    {boardLabel} <IonIcon name="chevron-down" />
                </button>
                {canCategorize && <button type="button" aria-haspopup="dialog" aria-expanded={categoryOpen}
                    onClick={() => setCategoryOpen(true)}>
                    {categories.find(c => c.key === category)?.name || '카테고리'}
                    <IonIcon name="chevron-down" />
                </button>}
            </div>
            <button type="button" className={styles.sort}
                aria-label={pinned ? '고정 우선, 최신순으로 전환' : '최신순, 고정 우선으로 전환'}
                onClick={() => setFilters({ ...filters, pinned: !pinned })}>
                <span className={styles.sortLabel}>
                    {pinned ? '고정 우선' : '최신순'}
                    <IonIcon name="swap-vertical-outline" aria-hidden="true" />
                </span>
            </button>
        </div>
        {failed && <button className={styles.more} onClick={() => setAttempt(n => n + 1)}>게시판 다시 불러오기</button>}
        {keyword === input.trim() ? <Results key={query} query={query} boards={boards} tab={tab} />
            : <SkeletonLayouts.NoticeList />}
        <BottomSheet open={draft !== null} onDismiss={() => setDraft(null)} title="게시판 선택" className={styles.sheet}>
            <div className={styles.options}>
                <button aria-pressed={!draft?.length} onClick={() => setDraft([])}>
                    {!draft?.length && <IonIcon name="checkmark" />}모든 게시판
                </button>
                {Object.entries(groups).map(([kind, name]) => (
                    <section key={kind}>
                        <h3>{name}</h3>
                        {boards.filter(b => b.kind === kind).map(board => {
                            const checked = draft?.includes(board.boardId);
                            return <button key={board.boardId} aria-pressed={checked}
                                onClick={() => setDraft(ids => !ids ? null : ids.includes(board.boardId)
                                    ? ids.filter(id => id !== board.boardId) : [...ids, board.boardId])}>
                                {checked && <IonIcon name="checkmark" />}{board.name}
                            </button>;
                        })}
                    </section>
                ))}
            </div>
            <button className={styles.apply} onClick={applyBoards}>
                {draft?.length ? draft.length + '개 게시판 보기' : '모든 게시판 보기'}
            </button>
        </BottomSheet>
        <BottomSheet open={categoryOpen} onDismiss={() => setCategoryOpen(false)}
            title="카테고리 선택" className={styles.sheet}>
            <div className={styles.categoryOptions}>
                {[{ key: '', name: '전체 카테고리' }, ...categories].map(({ key, name }) => (
                    <button type="button" key={key} aria-pressed={key === category} onClick={() => {
                        setFilters(current => ({ ...current, category: key }));
                        setCategoryOpen(false);
                    }}>
                        {name}
                        {key === category && <IonIcon name="checkmark" aria-hidden="true" />}
                    </button>
                ))}
            </div>
        </BottomSheet>
    </main>;
}
