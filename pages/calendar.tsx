import CalendarView from '../components/calendar/CalendarView';
import { useCalendar } from '../lib/calendar/useCalendar';

export default function CalendarPage() {
    const calendar = useCalendar();
    return <CalendarView calendar={calendar} />;
}
