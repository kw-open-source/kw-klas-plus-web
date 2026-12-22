import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import IonIcon from '@reacticons/ionicons';
import toast from 'react-hot-toast';
import styles from '../components/timetable/TimetableRenderer.module.css';
import schedule from '../components/timetable/Schedule.module.css';
import { timetableImage } from '../lib/timetable/timetableImage';
import { shareTimetableImage } from '../lib/timetable/shareTimetableImage';
import { useTimetable } from '../lib/timetable/useTimetable';
import { initialScheduleMode, scheduleModeKey, type ScheduleMode } from '../lib/timetable/scheduleMode';
import TimetableHeader from '../components/timetable/TimetableHeader';
import TimetableRenderer from '../components/timetable/TimetableRenderer';
import CalendarView from '../components/calendar/CalendarView';
import { useCalendar } from '../lib/calendar/useCalendar';
import Header from '../components/common/header';
import { useDocumentClass } from '../lib/core/useDocumentClass';
import { isNativeFeatureCompatible } from '../lib/core/nativeApp';
import KlasNativeBridge from '../lib/core/klasNativeBridge';
import Spacer from '../components/common/spacer';

function Schedule({ timetableData, yearHakgiLabel, handleClickTimetable }: ReturnType<typeof useTimetable>) {
    const [mode, setMode] = useState<ScheduleMode>(initialScheduleMode);
    const calendar = useCalendar(true, mode === 'calendar');
    const reduced = useReducedMotion();
    const entries = Object.values(timetableData ?? {}).flat();
    const [sharing, setSharing] = useState(false);

    useEffect(() => {
        const toggle = () => setMode(value => value === 'calendar' ? 'timetable' : 'calendar');
        window.addEventListener('klas-schedule-retap', toggle);
        return () => window.removeEventListener('klas-schedule-retap', toggle);
    }, []);

    useEffect(() => {
        try { localStorage.setItem(scheduleModeKey, mode); } catch { /* WebView storage is optional. */ }
        window.scrollTo(0, 0);
    }, [mode]);

    const share = async () => {
        if (sharing) return;
        setSharing(true);
        try {
            const image = await timetableImage(entries, yearHakgiLabel);
            await shareTimetableImage(image);
        } catch (error) {
            if (!(error instanceof Error && error.name === 'AbortError')) toast.error('시간표 이미지를 공유하지 못했어요.');
        } finally {
            setSharing(false);
        }
    };

    return <div className={schedule.page}>
        <Header title={
            <div className={schedule.segments} data-mode={mode} role="group" aria-label="일정 보기">
                <button aria-pressed={mode === 'timetable'} onClick={() => setMode('timetable')}>시간표</button>
                <button aria-pressed={mode === 'calendar'} onClick={() => setMode('calendar')}>캘린더</button>
            </div>
        } />
        <div className={schedule.panels}>
            <AnimatePresence initial={false}>
                <motion.div key={mode} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}
                    transition={{ duration: reduced ? 0 : .18 }}>
                    {mode === 'calendar' ? <CalendarView integrated calendar={calendar} /> : <>
                        <div className="schedule-context">
                            <button className="schedule-chip" onClick={() => KlasNativeBridge.openYearHakgiBottomSheet()}>
                                {yearHakgiLabel || '학기 선택'} <IonIcon name="chevron-down" />
                            </button>
                            {isNativeFeatureCompatible('timetablePreview') && entries.length > 0 && (
                                <button className={schedule.share} aria-busy={sharing} onClick={share} disabled={sharing || !yearHakgiLabel}>
                                    {sharing ? <span className={schedule.spinner} aria-hidden="true" /> :
                                        <IonIcon name="share-outline" aria-hidden="true" />}
                                    {sharing ? '생성 중' : '공유'}
                                </button>
                            )}
                        </div>
                        <div className={styles.live}>
                            <TimetableRenderer timetableData={timetableData} onClassClick={handleClickTimetable} highlightToday />
                        </div>
                        <Spacer y={80} />
                    </>}
                </motion.div>
            </AnimatePresence>
        </div>
    </div>;
}

export default function Timetable() {
    useDocumentClass('timetable-theme', 'root');
    const timetable = useTimetable();
    if (isNativeFeatureCompatible('schedule')) return <Schedule {...timetable} />;
    return <>
        <TimetableHeader yearHakgiLabel={timetable.yearHakgiLabel} />
        <div className={styles.live}>
            <TimetableRenderer timetableData={timetable.timetableData} onClassClick={timetable.handleClickTimetable} />
        </div>
        <Spacer y={80} />
    </>;
}
