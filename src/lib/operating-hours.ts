import type { OperatingScheduleStatus } from '../types.ts';

export const DEFAULT_OPERATING_LOCK_ENABLED = true;
export const DEFAULT_OPERATING_OPEN_TIME = '06:00';
export const DEFAULT_OPERATING_CLOSE_TIME = '20:00';
export const DEFAULT_OPERATING_TIMEZONE = 'Africa/Lusaka';

export const FIXED_OPERATING_SCHEDULE = {
  lockEnabled: DEFAULT_OPERATING_LOCK_ENABLED,
  openTime: DEFAULT_OPERATING_OPEN_TIME,
  closeTime: DEFAULT_OPERATING_CLOSE_TIME,
  timezone: DEFAULT_OPERATING_TIMEZONE,
} as const;

export function isValidTimeHHMM(value: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(value || '').trim());
}

export function isValidIanaTimezone(tz: string): boolean {
  const clean = String(tz || '').trim();
  if (!clean) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: clean }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function parseTimeToMinutes(hhmm: string, fallbackMinutes: number): number {
  if (!isValidTimeHHMM(hhmm)) return fallbackMinutes;
  const [h, m] = hhmm.split(':').map((part) => Number(part));
  return h * 60 + m;
}

function getLocalClockParts(
  now: Date,
  timezone: string
): { hour: number; minute: number; localHHMM: string; resolvedTimezone: string } {
  const tz = isValidIanaTimezone(timezone) ? timezone.trim() : DEFAULT_OPERATING_TIMEZONE;
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minuteStr = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const hour = Number(hourStr) % 24;
  const minute = Number(minuteStr) % 60;
  return {
    hour,
    minute,
    localHHMM: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    resolvedTimezone: tz,
  };
}

export function evaluateOperatingSchedule(
  _config?: {
    operatingLockEnabled?: boolean | null;
    operatingOpenTime?: string | null;
    operatingCloseTime?: string | null;
    operatingTimezone?: string | null;
  } | null,
  now: Date = new Date()
): OperatingScheduleStatus {
  // Schedule is permanently fixed and cannot be paused or rescheduled by anyone.
  const lockEnabled = FIXED_OPERATING_SCHEDULE.lockEnabled;
  const openTime = FIXED_OPERATING_SCHEDULE.openTime;
  const closeTime = FIXED_OPERATING_SCHEDULE.closeTime;
  const clock = getLocalClockParts(now, FIXED_OPERATING_SCHEDULE.timezone);

  const openMinutes = parseTimeToMinutes(openTime, 6 * 60);
  const closeMinutes = parseTimeToMinutes(closeTime, 20 * 60);
  const currentMinutes = clock.hour * 60 + clock.minute;

  const isOpenNow =
    openMinutes < closeMinutes
      ? currentMinutes >= openMinutes && currentMinutes < closeMinutes
      : currentMinutes >= openMinutes || currentMinutes < closeMinutes;

  const isClosedNow = !isOpenNow;
  const targetMinutes = isClosedNow ? openMinutes : closeMinutes;
  let minutesUntilChange = targetMinutes - currentMinutes;
  if (minutesUntilChange <= 0) {
    minutesUntilChange += 24 * 60;
  }

  return {
    lockEnabled,
    isClosedNow,
    openTime,
    closeTime,
    timezone: clock.resolvedTimezone,
    currentLocalTime: clock.localHHMM,
    nextChangeLabel: isClosedNow
      ? `Opens at ${openTime} hrs`
      : `Locks at ${closeTime} hrs`,
    minutesUntilChange,
  };
}

export function formatMinutesCountdown(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}
