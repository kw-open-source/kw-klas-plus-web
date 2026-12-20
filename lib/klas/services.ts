import { KLAS } from '../core/klas';
import { aggregateLecturePlan, aggregateLectureNotices } from './aggregates';

export function loadLecturePlan(token: string, subj: string) {
    return aggregateLecturePlan(KLAS, token, subj);
}

export function loadLectureNotices(token: string, all = false) {
    return aggregateLectureNotices(KLAS, token, all);
}
