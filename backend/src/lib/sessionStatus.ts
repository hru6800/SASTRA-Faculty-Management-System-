import type {
  DerivedAttendanceStatus,
  DerivedClassStatus,
  DerivedSessionStatus,
  SessionEntryType,
  SessionRecordStatus,
  SessionStatusTone,
} from '@sastra/shared';

export interface SessionStatusInput {
  id: string;
  sessionDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  recordStatus: SessionRecordStatus;
  entryType: SessionEntryType;
  attendanceSubmitted: boolean;
}

export interface StatusCalculationOptions {
  now: Date;
  timezone?: string;
  advanceAttendanceAllowed?: boolean;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function localFormatter(timezone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timezone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  formatters.set(timezone, formatter);
  return formatter;
}

export function getLocalDateTimeParts(
  now: Date,
  timezone = 'Asia/Kolkata',
): { localDate: string; localTime: string; secondsFromMidnight: number; isoDayOfWeek: number } {
  const formatter = localFormatter(timezone);

  const parts = formatter.formatToParts(now);
  const map = new Map<string, string>();
  for (const p of parts) {
    map.set(p.type, p.value);
  }

  const year = map.get('year') ?? '1970';
  const month = map.get('month') ?? '01';
  const day = map.get('day') ?? '01';
  const hour = Number(map.get('hour') ?? '0');
  const minute = Number(map.get('minute') ?? '0');
  const second = Number(map.get('second') ?? '0');
  const weekday = (map.get('weekday') ?? 'Mon').slice(0, 3);

  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');

  return {
    localDate: `${year}-${month}-${day}`,
    localTime: `${hh}:${mm}:${ss}`,
    secondsFromMidnight: hour * 3600 + minute * 60 + second,
    isoDayOfWeek: weekdayMap[weekday] ?? 1,
  };
}

/** Interpret a campus wall clock independently of the process timezone.
 * At a repeated hour use its later occurrence. A skipped hour moves forward by the DST gap.
 */
export function campusInstant(date: string, time: string, timezone: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const offsets = [-86400_000, 86400_000].map(delta => {
    const sample = wall + delta;
    const local = getLocalDateTimeParts(new Date(sample), timezone);
    return Date.parse(`${local.localDate}T${local.localTime}Z`) - sample;
  });
  const candidates = [...new Set(offsets)].map(offset => wall - offset);
  const matches = candidates.filter(candidate => {
    const parts = getLocalDateTimeParts(new Date(candidate), timezone);
    return parts.localDate === date && parts.localTime === time + ':00';
  });
  return new Date(Math.max(...(matches.length ? matches : candidates)));
}

export function parseHhmmToSeconds(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return h * 3600 + m * 60;
}

export function formatCountdownLabel(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null;
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function deriveSingleSessionStatus(
  session: SessionStatusInput,
  options: StatusCalculationOptions,
): DerivedSessionStatus {
  const timezone = options.timezone || 'Asia/Kolkata';
  const advanceAllowed = Boolean(options.advanceAttendanceAllowed);
  const local = getLocalDateTimeParts(options.now, timezone);

  // 1. Cancelled & Rescheduled always take precedence and are NEVER red/pending
  if (session.recordStatus === 'CANCELLED') {
    return {
      classStatus: 'CANCELLED',
      classStatusLabel: 'Cancelled',
      attendanceStatus: 'CANCELLED',
      attendanceStatusLabel: 'Cancelled',
      attendanceTone: 'neutral',
      isCurrent: false,
      isNext: false,
      isRedPending: false,
      requiresAttendance: false,
      countdownSeconds: null,
      countdownLabel: null,
      timezone,
      localNowDate: local.localDate,
      localNowTime: local.localTime,
    };
  }

  if (session.recordStatus === 'RESCHEDULED') {
    return {
      classStatus: 'RESCHEDULED',
      classStatusLabel: 'Rescheduled',
      attendanceStatus: 'RESCHEDULED',
      attendanceStatusLabel: 'Rescheduled',
      attendanceTone: 'neutral',
      isCurrent: false,
      isNext: false,
      isRedPending: false,
      requiresAttendance: false,
      countdownSeconds: null,
      countdownLabel: null,
      timezone,
      localNowDate: local.localDate,
      localNowTime: local.localTime,
    };
  }

  const isToday = session.sessionDate === local.localDate;
  const now = options.now.getTime();
  const start = isToday ? campusInstant(session.sessionDate, session.startTime, timezone).getTime() : 0;
  const end = isToday ? campusInstant(session.sessionDate, session.endTime, timezone).getTime() : 0;
  const isInProgress = isToday && now >= start && now < end;
  const hasEnded = session.sessionDate < local.localDate || (isToday && now >= end);
  const isFuture = session.sessionDate > local.localDate || (isToday && now < start);

  let classStatus: DerivedClassStatus;
  let classStatusLabel: string;
  if (isInProgress) {
    classStatus = 'IN_PROGRESS';
    classStatusLabel = 'In Progress';
  } else if (hasEnded) {
    classStatus = 'COMPLETED';
    classStatusLabel = 'Completed';
  } else {
    classStatus = 'UPCOMING';
    classStatusLabel = 'Upcoming';
  }

  let attendanceStatus: DerivedAttendanceStatus;
  let attendanceStatusLabel: string;
  let attendanceTone: SessionStatusTone;
  let isRedPending = false;
  const requiresAttendance = session.entryType === 'TEACHING';

  if (!requiresAttendance) {
    attendanceStatus = 'NOT_REQUIRED';
    attendanceStatusLabel = 'No Attendance Required';
    attendanceTone = 'neutral';
  } else if (session.attendanceSubmitted) {
    attendanceStatus = 'SUBMITTED';
    attendanceStatusLabel = 'Attendance Taken';
    attendanceTone = 'green';
  } else if (isInProgress) {
    attendanceStatus = 'PENDING';
    attendanceStatusLabel = 'Attendance Pending';
    attendanceTone = 'red';
    isRedPending = true;
  } else if (hasEnded) {
    attendanceStatus = 'NOT_TAKEN';
    attendanceStatusLabel = 'Attendance Not Taken';
    attendanceTone = 'red';
    isRedPending = true;
  } else if (isFuture && advanceAllowed) {
    attendanceStatus = 'PENDING';
    attendanceStatusLabel = 'Attendance Pending';
    attendanceTone = 'red';
    isRedPending = true;
  } else {
    attendanceStatus = 'UPCOMING';
    attendanceStatusLabel = 'Upcoming';
    attendanceTone = 'neutral';
  }

  const countdownSeconds = isInProgress
    ? Math.ceil((end - now) / 1000)
    : null;

  return {
    classStatus,
    classStatusLabel,
    attendanceStatus,
    attendanceStatusLabel,
    attendanceTone,
    isCurrent: isInProgress,
    isNext: false,
    isRedPending,
    requiresAttendance,
    countdownSeconds,
    countdownLabel: formatCountdownLabel(countdownSeconds),
    timezone,
    localNowDate: local.localDate,
    localNowTime: local.localTime,
  };
}

export function deriveStatusesForSessions(
  sessions: SessionStatusInput[],
  options: StatusCalculationOptions,
): Map<string, DerivedSessionStatus> {
  const timezone = options.timezone || 'Asia/Kolkata';
  const result = new Map<string, DerivedSessionStatus>();
  let next: SessionStatusInput | undefined;
  for (const session of sessions) {
    const derived = deriveSingleSessionStatus(session, options);
    result.set(session.id, derived);
    if (derived.classStatus === 'UPCOMING' && (!next || session.sessionDate < next.sessionDate ||
        (session.sessionDate === next.sessionDate && (session.startTime < next.startTime ||
          (session.startTime === next.startTime && session.id < next.id))))) {
      next = session;
    }
  }
  if (next) {
    const status = result.get(next.id)!;
    const start = campusInstant(next.sessionDate, next.startTime, timezone);
    status.isNext = true;
    status.countdownSeconds = Math.max(0, Math.ceil((start.getTime() - options.now.getTime()) / 1000));
    status.countdownLabel = formatCountdownLabel(status.countdownSeconds);
  }

  return result;
}

export function computeWeeklyTeachingHours(
  entries: Array<{
    entryType: SessionEntryType;
    startTime: string;
    endTime: string;
    isActive?: boolean;
  }>,
): number {
  let totalMinutes = 0;
  for (const e of entries) {
    if (e.isActive === false) continue;
    if (e.entryType !== 'TEACHING') continue;
    const diff =
      (parseHhmmToSeconds(e.endTime) - parseHhmmToSeconds(e.startTime)) / 60;
    if (diff > 0) {
      totalMinutes += diff;
    }
  }
  return Math.round((totalMinutes / 60) * 100) / 100;
}
