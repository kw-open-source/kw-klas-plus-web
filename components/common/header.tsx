import { isDemoSession } from '../../lib/core/demoSession';
import { useContext, useEffect, useRef, useState } from "react";
import type { DetailedHTMLProps, HTMLAttributes, ReactNode, Ref } from 'react';
import { createPortal } from 'react-dom';
import IonIcon from "@reacticons/ionicons";
import Spacer from "../common/spacer";
import KlasNativeBridge from "../../lib/core/klasNativeBridge";
import toast, { Toaster } from 'react-hot-toast';
import { HeaderGradualBlur } from "./GradualBlur";
import { useSearch } from '../search/SearchProvider';
import HomeTabHeaderContext from './HomeTabHeaderContext';

declare module 'react' {
    namespace JSX {
        interface IntrinsicElements {
            'released-badge': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { 'channel-id': string };
            'released-page': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { 'channel-id': string };
        }
    }
}

interface HeaderBarProps {
    title?: ReactNode;
    titleRef?: Ref<HTMLDivElement>;
    inactive?: boolean;
    notice?: boolean;
    schedule?: boolean;
}

const RELEASED_CHANNEL_ID = "b8696cec-f681-43a8-9baa-d5737483003e";

const handleChangelogClick = () => {
    try {
        KlasNativeBridge.openPage("https://klasplus.yuntae.in/changelog")
    } catch (error) {
        toast("앱을 최신버전으로 업데이트해주세요.")
    }
};

function ChangelogAction() {
    const badgeProbeRef = useRef<HTMLElement | null>(null);
    const [hasUnreadRelease, setHasUnreadRelease] = useState(false);

    useEffect(() => {
        let badgeObserver: ResizeObserver | undefined;
        let isDisposed = false;

        const observeBadge = () => {
            const badgeElement = badgeProbeRef.current;
            if (!badgeElement || isDisposed) return;

            const updateUnreadState = () => {
                // The calendar hides the header without changing the unread state.
                if (badgeElement.closest('[hidden]')) return;
                const { width, height } = badgeElement.getBoundingClientRect();
                setHasUnreadRelease(width > 0 && height > 0);
            };

            updateUnreadState();
            badgeObserver = new ResizeObserver(updateUnreadState);
            badgeObserver.observe(badgeElement);
        };

        customElements.whenDefined("released-badge").then(observeBadge);

        return () => {
            isDisposed = true;
            badgeObserver?.disconnect();
        };
    }, []);

    return (
        <>
            <span className="released-badge-probe" aria-hidden="true">
                <released-badge
                    ref={badgeProbeRef}
                    channel-id={RELEASED_CHANNEL_ID}
               ></released-badge>
            </span>

            {hasUnreadRelease && (
                <button
                    type="button"
                    className="app-header-changelog"
                    onClick={handleChangelogClick}
                    aria-label="업데이트 내역 열기"
               >
                    <span className="app-header-changelog-dot" aria-hidden="true" />
                    <IonIcon
                        name='gift-outline'
                        className="app-header-action-icon"
                   />
                </button>
            )}
        </>
    );
}

export async function openNoticeSettings(keyword = '') {
    try {
        await KlasNativeBridge.openNoticeSettings(keyword);
    } catch {
        toast.error('알림 설정을 열지 못했어요.');
    }
}

export function HeaderBar({ schedule, notice, title, titleRef, inactive = false }: HeaderBarProps) {
    const search = useSearch();
    return (
        <>
            <Toaster position="bottom-center" />
            <div className="app-header" data-schedule={schedule || undefined} hidden={inactive}>
                <div className="app-header-inner">
                    <div ref={titleRef} className="app-header-title" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
                        {title}
                    </div>
                    <div className="app-header-actions">
                        {notice && !isDemoSession() && (
                            <button type="button" className="app-header-action" aria-label="공지 알림 설정"
                                onClick={() => openNoticeSettings()}>
                                <IonIcon name="notifications-outline" aria-hidden="true" className="app-header-action-icon" />
                            </button>
                        )}
                        {!schedule && <ChangelogAction />}

                        {!notice && search?.enabled && (
                            <button
                                type="button"
                                className="app-header-action"
                                onClick={search.show}
                                data-rybbit-event="search_clicked"
                                aria-label="통합 검색 열기"
                                aria-haspopup="dialog"
                           >
                                <IonIcon name="search-outline" aria-hidden="true"
                                    className="app-header-action-icon" />

                            </button>
                        )}
                        <button
                            type="button"
                            className="app-header-action"
                            onClick={() => KlasNativeBridge.openOptionsMenu()}
                            aria-label="메뉴 열기"
                       >
                            <IonIcon
                                name='ellipsis-vertical'
                                className="app-header-action-icon"
                           />
                        </button>
                    </div>
                </div>


                <HeaderGradualBlur />
            </div>
        </>
    );
}

function Header({ title }: { title: ReactNode }) {
    const homeTabHeader = useContext(HomeTabHeaderContext);

    const titleHost = homeTabHeader?.titleHost;
    return (
        <>
            {homeTabHeader ? titleHost && createPortal(title, titleHost) : <HeaderBar title={title} />}
            <Spacer y={75} className="app-header-spacer" />
        </>
    );
}

export default Header;
