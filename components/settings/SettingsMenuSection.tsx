import { isDemoSession } from '../../lib/core/demoSession';
import { useEffect, useState } from 'react';
import { isNativeFeatureCompatible } from '../../lib/core/nativeApp';
import { supportsNoticeSettings } from '../../lib/core/deadlineNotificationSettings';
import { useDocumentClass } from '../../lib/core/useDocumentClass';
import KlasNativeBridge from '../../lib/core/klasNativeBridge';
import IonIcon from '@reacticons/ionicons';

const handleYearHakgiSelect = () => {
    if (typeof window !== 'undefined' && KlasNativeBridge) {
        KlasNativeBridge.openYearHakgiSelectModal();
    }
};

const handleLibraryQRSettings = () => {
    if (typeof window !== 'undefined' && KlasNativeBridge) {
        KlasNativeBridge.openLibraryQRSettingsModal();
    }
};

const formatYearHakgi = (yearHakgi: string | null | undefined) => {
    if (!yearHakgi) return '';
    return yearHakgi
        .replace(",3", ",하계계절")
        .replace(",4", ",동계계절")
        .replace(",", "년도 ") + "학기";
};

/**
 * 설정 메뉴 섹션 컴포넌트
 * @param {Object} props
 * @param {string} props.yearHakgi - 표시할 학기
 * @returns {JSX.Element}
 */
const SettingsMenuSection = ({ yearHakgi }: { yearHakgi?: string | null }) => {
    useDocumentClass('settings-labels');
    const [notices, setNotices] = useState(false);
    useEffect(() => {
        if (!isNativeFeatureCompatible('notice') || isDemoSession()) return;
        let active = true;
        void supportsNoticeSettings().then(value => { if (active) setNotices(value); });
        return () => { active = false; };
    }, []);

    return (
        <>
            <button
                type="button"
                className="tw:flex tw:justify-between tw:items-center"
                onClick={handleYearHakgiSelect}
            >
                <span>표시할 학기</span>
                <span className="tw:opacity-80 tw:text-[14px]">
                    {formatYearHakgi(yearHakgi)}
                </span>
            </button>

            <button
                type="button"
                className="tw:flex tw:justify-between tw:items-center"
                onClick={handleLibraryQRSettings}
            >
                <span>중앙도서관 출입증 설정</span>
                <span className="tw:opacity-80 tw:text-[14px]">
                    <IonIcon name="chevron-forward-outline" />
                </span>
            </button>
            {notices && (
                <button type="button" className="tw:flex tw:justify-between tw:items-center"
                    onClick={async () => {
                        try { await KlasNativeBridge.openNoticeNotificationSettings(); }
                        catch { setNotices(false); }
                    }}>
                    <span>공지사항 알림 설정</span>
                    <IonIcon name="chevron-forward-outline" />
                </button>
            )}
        </>
    );
};

export default SettingsMenuSection;
