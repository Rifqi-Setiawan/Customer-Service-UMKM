/** Tanggal toko berbentuk 'YYYY-MM-DD' menurut Asia/Jakarta (UTC+7, tanpa DST). */
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const toDate = (instant: number): string => new Date(instant).toISOString().slice(0, 10);

export function todayInJakarta(now: Date): string {
  return toDate(now.getTime() + JAKARTA_OFFSET_MS);
}

export function addDays(date: string, days: number): string {
  return toDate(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && toDate(parsed) === value;
}
