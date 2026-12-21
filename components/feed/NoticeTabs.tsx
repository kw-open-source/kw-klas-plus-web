import type { FeedNoticeCategory } from '../../lib/noticeApi';
import styles from './NoticeTabs.module.css';
const tabs = [
    { id: "", label: "전체" },
    { id: "academic", label: "학사" }
] as const;

function NoticeTabs({ activeTab, onTabChange }: { activeTab: FeedNoticeCategory; onTabChange: (id: FeedNoticeCategory) => void }) {
    return (
        <div className={`tw:top-[10px] tw:right-[10px] ${styles.tabs}`}>
            {tabs.map((tab) => (
                <div
                    key={tab.id}
                    onClick={() => onTabChange(tab.id)}
                    className={`tw:cursor-pointer ${styles.tab}`} style={{ background: activeTab === tab.id ? 'var(--button-background)' : 'transparent', color: activeTab === tab.id ? 'var(--button-text)' : 'var(--text-color)' }}
               >
                    {tab.label}
                </div>
            ))}
        </div>
    );
}

export default NoticeTabs;
