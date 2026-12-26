import { formatDateTime } from "@/shared/lib/datetime";

export type HistoryRange = [start: string, end: string];
export const HISTORY_DAYS = 90;
const DAY = 86_400_000;

export function todayInBeijing() {
  return formatDateTime(new Date().toISOString()).slice(0, 10);
}

// Do calendar arithmetic on date-only ISO strings, independent of the browser's time zone.
function shift(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

function daysIn([start, end]: HistoryRange) {
  return (Date.parse(end) - Date.parse(start)) / DAY + 1;
}

export function recentHistoryRange(today = todayInBeijing()): HistoryRange {
  return [shift(today, 1 - HISTORY_DAYS), today];
}

// Long selections page backwards from their end. Short selections step by their
// original length, even when the last period is shortened at today's boundary.
export function historyPage(range: HistoryRange, page: number, today: string) {
  const days = daysIn(range);
  const pages = Math.ceil(days / HISTORY_DAYS);
  const size = Math.min(days, HISTORY_DAYS);
  const end = shift(range[1], -page * size);
  const start = shift(end, 1 - size);
  return {
    start: pages > 1 && start < range[0] ? range[0] : start,
    end: end > today ? today : end,
    pages
  };
}

function isDate(value: string | null): value is string {
  return !!value && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && shift(value, 0) === value;
}

export function parseHistoryRange(params: URLSearchParams): HistoryRange | null {
  const start = params.get("start");
  const end = params.get("end");
  if (start === null && end === null) return recentHistoryRange();
  if (!isDate(start) || !isDate(end) || start > end || daysIn([start, end]) > HISTORY_DAYS) return null;
  return [start, end];
}

export function historyBounds([start, end]: HistoryRange) {
  return {
    from: new Date(start + "T00:00:00+08:00").toISOString(),
    until: new Date(Date.parse(end + "T00:00:00+08:00") + DAY).toISOString()
  };
}
