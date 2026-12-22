import type { CalendarEvent, CalendarEventInput, CalendarSlot, KlasCalendarEvent } from './types';
import { hasKlasSession } from '../core/nativeApp';
import KlasNativeBridge from '../core/klasNativeBridge';
import { useNativeBottomSheet } from '../core/useNativeBottomSheet';
import { useState, useEffect, useRef } from 'react';
import moment from 'moment';
import { KLAS } from '../core/klas';
import { formatCalendarEvents, getEventsForDate, getDefaultSelectedDate } from './calendarUtils';
import { saveCalendarEvent, deleteCalendarEvent, formatEventForForm } from './calendarActions';

const emptyEvents: CalendarEvent[] = [];

export function useCalendar(integrated = false, visible = true) {
    const [token, setToken] = useState<string | null>(null);
    const request = useRef<AbortController | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [loadedMonth, setLoadedMonth] = useState<{ key: string; events: CalendarEvent[] } | null>(null);
    const [selectedDate, setSelectedDate] = useState(moment().toDate());
    const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isAddingEvent, setIsAddingEvent] = useState(false);
    const [selectedDayEvents, setSelectedDayEvents] = useState<CalendarEvent[]>([]);
    const [currentMonth, setCurrentMonth] = useState(moment());
    const monthKey = currentMonth.format('YYYY-MM');
    const events = loadedMonth?.key === monthKey ? loadedMonth.events : emptyEvents;
    const [yearHakgi, setYearHakgi] = useState(() => {
        if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            const retrievedYearHakgi = urlParams.get('yearHakgi');
            if (retrievedYearHakgi) return retrievedYearHakgi;

            return localStorage.getItem('currentYearHakgi');
        }
        return null;
    });
    const [isDaySheetOpen, setIsDaySheetOpen] = useState(false);

    useEffect(() => {
        if (integrated) return;
        const receiveToken = (receivedToken: string | null) => {
            if (!hasKlasSession(receivedToken)) return;
            if (receivedToken) setToken(receivedToken);
        };
        window.receiveToken = receiveToken;
        try { KlasNativeBridge.completePageLoad(); } catch { /* No native host. */ }

        return () => {
            if (window.receiveToken === receiveToken) delete window.receiveToken;
        };
    }, [integrated]);

    useEffect(() => {
        if (!hasKlasSession(token)) return;
        void fetchEvents().catch(error => {
            if (error.name !== 'AbortError') console.error('Failed to fetch events:', error);
        });
        return () => request.current?.abort();
    }, [token, monthKey]);

    useEffect(() => {
        const clearSchedule = () => {
            request.current?.abort();
            setLoadedMonth(null);
            setIsModalOpen(false);
            setIsDaySheetOpen(false);
        };
        window.addEventListener('klas-search-reset', clearSchedule);
        return () => window.removeEventListener('klas-search-reset', clearSchedule);
    }, []);

    // 월 변경시 선택된 날짜 초기화 (오늘 날짜 또는 해당 월 1일)
    useEffect(() => {
        const newSelectedDate = getDefaultSelectedDate(currentMonth);
        setSelectedDate(newSelectedDate);
    }, [currentMonth]);

    // 이벤트 목록이나 선택된 날짜가 변경되었을 때 하단 시트용 이벤트 목록 업데이트
    useEffect(() => {
        updateSelectedDayEvents(selectedDate);
    }, [events, selectedDate]);

    useEffect(() => {
        if (visible) return;
        setIsModalOpen(false);
        setIsDaySheetOpen(false);
    }, [visible]);

    useNativeBottomSheet(visible && (isModalOpen || isDaySheetOpen), () => {
        setIsModalOpen(false);
        setIsDaySheetOpen(false);
    });

    const updateSelectedDayEvents = (date: Date) => {
        const filteredEvents = getEventsForDate(events, date);
        setSelectedDayEvents(filteredEvents);
    };

    const fetchEvents = async () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setIsLoading(true);
        setLoadFailed(false);
        try {
            const data = await KLAS<KlasCalendarEvent[]>("https://klas.kw.ac.kr/std/ads/admst/MySchdulMonthTableList.do", token, {
                start: currentMonth.clone().startOf('month').format('YYYY-MM-DD'),
                end: currentMonth.clone().endOf('month').format('YYYY-MM-DD'),
            }, { signal: controller.signal });
            const formatted = formatCalendarEvents(data);
            if (!controller.signal.aborted) setLoadedMonth({ key: monthKey, events: formatted });
            return formatted;
        } catch (error) {
            if (!controller.signal.aborted) setLoadFailed(true);
            throw error;
        } finally {
            if (!controller.signal.aborted) setIsLoading(false);
        }
    };

    const handleSlotSelect = (slotInfo: CalendarSlot) => {
        setSelectedDate(slotInfo.start);
        setSelectedEvent(null);
        updateSelectedDayEvents(slotInfo.start);
        setIsAddingEvent(false);
        setIsDaySheetOpen(true);
    };

    const handleEventSelect = (event: CalendarEvent) => {
        setSelectedEvent(event);
        setIsAddingEvent(false);
        setIsModalOpen(true);
    };

    const handleNavigate = (newDate: Date) => {
        const newMoment = moment(newDate);
        if (!newMoment.isSame(currentMonth, 'month')) {
            setIsLoading(true);
            setLoadFailed(false);
        }
        setCurrentMonth(newMoment);
    };

    const openAddEventModal = () => {
        setIsAddingEvent(true);
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setIsAddingEvent(false);
        setSelectedEvent(null);
    };

    const notifyNativeCalendarChanged = async () => {
        try {
            await KlasNativeBridge.syncCalendar();
        } catch (error) { }
    };

    const handleUncertainMutation = async (error: { code?: string; message: string }) => {
        if (error.code !== 'OUTCOME_UNKNOWN') return false;
        await fetchEvents().catch(() => {});
        closeModal();
        await notifyNativeCalendarChanged();
        window.alert(error.message);
        return true;
    };

    const handleSaveEvent = async (eventData: CalendarEventInput) => {
        try {
            await saveCalendarEvent(token, eventData);
            await fetchEvents();
            closeModal();
            await notifyNativeCalendarChanged();
            return true;
        } catch (error) {
            if (await handleUncertainMutation(error)) return false;
            console.error('Failed to save event:', error);
            return false;
        }
    };

    const handleDeleteEvent = async (eventData: CalendarEventInput) => {
        try {
            const result = await deleteCalendarEvent(token, eventData);
            if (result === undefined) {
                return false;
            }
            await fetchEvents();
            closeModal();
            await notifyNativeCalendarChanged();
            return true;
        } catch (error) {
            if (await handleUncertainMutation(error)) return false;
            console.error('Failed to delete event:', error);
            return false;
        }
    };

    return {
        token,
        events,
        selectedDate,
        selectedEvent,
        isModalOpen,
        isAddingEvent,
        selectedDayEvents,
        currentMonth,
        yearHakgi,
        isDaySheetOpen,
        isLoading,
        loadFailed,

        setToken,
        setYearHakgi,
        setIsDaySheetOpen,
        handleSlotSelect,
        handleEventSelect,
        handleNavigate,
        openAddEventModal,
        closeModal,
        updateSelectedDayEvents,
        fetchEvents,
        handleSaveEvent,
        handleDeleteEvent,

        formatEventForForm
    };
}
