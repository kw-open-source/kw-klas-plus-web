export type ScheduleMode = 'timetable' | 'calendar';
export const scheduleModeKey = 'klasplus.schedule.mode';

export function initialScheduleMode(): ScheduleMode {
    if (typeof window === 'undefined') return 'timetable';
    const requested = new URLSearchParams(window.location.search).get('mode');
    if (requested === 'calendar' || requested === 'timetable') return requested;
    try {
        return localStorage.getItem(scheduleModeKey) === 'calendar' ? 'calendar' : 'timetable';
    } catch {
        return 'timetable';
    }
}
