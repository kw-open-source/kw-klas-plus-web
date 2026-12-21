import type { CalendarEvent, CalendarEventInput, CalendarSlot, KlasCalendarEvent } from './types';
import { hasKlasSession } from '../core/nativeApp';
import KlasNativeBridge from '../core/klasNativeBridge';
import { useState, useEffect, useRef } from 'react';
import moment from 'moment';
import { KLAS } from '../core/klas';
import { formatCalendarEvents, getEventsForDate, getDefaultSelectedDate } from './calendarUtils';
import { saveCalendarEvent, deleteCalendarEvent, formatEventForForm } from './calendarActions';

export function useCalendar(integrated = false) {
    const [token, setToken] = useState<string | null>(null);
    const request = useRef<AbortController | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [selectedDate, setSelectedDate] = useState(moment().toDate());
    const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isAddingEvent, setIsAddingEvent] = useState(false);
    const [selectedDayEvents, setSelectedDayEvents] = useState<CalendarEvent[]>([]);
    const [currentMonth, setCurrentMonth] = useState(moment());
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
        window.receiveToken = function (receivedToken) {
            if (!hasKlasSession(receivedToken)) return;
            if (receivedToken) setToken(receivedToken);
        };

        window.closeWebViewBottomSheet = function () {
            setIsModalOpen(false);
            setIsDaySheetOpen(false);
        };

        if (!integrated) {
            try { KlasNativeBridge.completePageLoad(); } catch { /* No native host. */ }
        }

        return () => {
            window.receiveToken = undefined;
            window.closeWebViewBottomSheet = undefined;
        };
    }, [integrated]);

    useEffect(() => {
        if (!hasKlasSession(token)) return;
        void fetchEvents().catch(error => {
            if (error.name !== 'AbortError') console.error('Failed to fetch events:', error);
        });
        return () => request.current?.abort();
    }, [token, currentMonth]);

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
        if (isModalOpen || isDaySheetOpen) {
            KlasNativeBridge.openWebViewBottomSheet();
        } else {
            KlasNativeBridge.closeWebViewBottomSheet();
        }
    }, [isModalOpen, isDaySheetOpen]);

    const updateSelectedDayEvents = (date: Date) => {
        const filteredEvents = getEventsForDate(events, date);
        setSelectedDayEvents(filteredEvents);
    };

    const fetchEvents = async () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setIsLoading(true);
        try {
            const data = await KLAS<KlasCalendarEvent[]>("https://klas.kw.ac.kr/std/ads/admst/MySchdulMonthTableList.do", token, {
                start: currentMonth.clone().startOf('month').format('YYYY-MM-DD'),
                end: currentMonth.clone().endOf('month').format('YYYY-MM-DD'),
            }, { signal: controller.signal });
            const formatted = formatCalendarEvents(data);
            if (!controller.signal.aborted) setEvents(formatted);
            return formatted;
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
