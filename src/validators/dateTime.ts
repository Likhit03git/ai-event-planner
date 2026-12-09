const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function getTodayInKolkata(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

export function isValidCalendarDate(dateStr: string): boolean {
  const match = DATE_REGEX.exec(dateStr);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function isDateBeforeTodayKolkata(dateStr: string, now: Date = new Date()): boolean {
  const today = getTodayInKolkata(now);
  return dateStr < today;
}

export function parseTimeToMinutes(timeStr: string): number | null {
  const match = TIME_REGEX.exec(timeStr.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

export interface EventWindow {
  startMin: number;
  endMin: number;
  crossesMidnight: boolean;
}

export function getEventWindow(startTime: string, endTime: string): EventWindow | null {
  const startMin = parseTimeToMinutes(startTime);
  const rawEndMin = parseTimeToMinutes(endTime);
  if (startMin === null || rawEndMin === null || startMin === rawEndMin) {
    return null;
  }
  const crossesMidnight = rawEndMin < startMin;
  const endMin = crossesMidnight ? rawEndMin + 1440 : rawEndMin;
  return { startMin, endMin, crossesMidnight };
}

export function normalizeTimeInWindow(rawMin: number, window: EventWindow): number {
  if (window.crossesMidnight && rawMin < window.startMin) {
    return rawMin + 1440;
  }
  return rawMin;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}
