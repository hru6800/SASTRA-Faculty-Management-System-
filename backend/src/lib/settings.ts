import { inArray } from 'drizzle-orm';
import type { BellPeriod, DemoClockConfig } from '@sastra/shared';
import type { AppDatabase } from '../db/index.js';
import { institutionSettings } from '../db/schema.js';

export const DEFAULT_BELL_PERIODS: BellPeriod[] = [
  { code: 'P1', label: 'Period 1', startTime: '08:45', endTime: '09:45', isBreak: false },
  { code: 'P2', label: 'Period 2', startTime: '09:45', endTime: '10:45', isBreak: false },
  { code: 'BRK1', label: 'Morning Break', startTime: '10:45', endTime: '11:00', isBreak: true },
  { code: 'P3', label: 'Period 3', startTime: '11:00', endTime: '12:00', isBreak: false },
  { code: 'P4', label: 'Period 4', startTime: '12:00', endTime: '13:00', isBreak: false },
  { code: 'P5', label: 'Period 5', startTime: '13:00', endTime: '14:00', isBreak: false },
  { code: 'P6', label: 'Period 6', startTime: '14:00', endTime: '15:00', isBreak: false },
  { code: 'BRK2', label: 'Afternoon Break', startTime: '15:00', endTime: '15:15', isBreak: true },
  { code: 'P7', label: 'Period 7', startTime: '15:15', endTime: '16:15', isBreak: false },
  { code: 'P8', label: 'Period 8', startTime: '16:15', endTime: '17:15', isBreak: false },
];

export interface InstitutionalRuntimeSettings {
  timezone: string;
  advanceAttendanceAllowed: boolean;
  bellPeriods: BellPeriod[];
  demoClock: DemoClockConfig;
}

export async function getInstitutionalRuntimeSettings(
  db: Pick<AppDatabase, 'select'>,
): Promise<InstitutionalRuntimeSettings> {
  const rows = await db
    .select()
    .from(institutionSettings)
    .where(
      inArray(institutionSettings.key, [
        'timezone',
        'advance_attendance_allowed',
        'bell_periods',
        'demo_clock',
      ]),
    );

  const map = new Map<string, unknown>();
  for (const r of rows) {
    map.set(r.key, r.value);
  }

  const rawTz = map.get('timezone');
  const timezone =
    typeof rawTz === 'string' && rawTz.trim() ? rawTz.trim() : 'Asia/Kolkata';

  const advanceAttendanceAllowed = map.get('advance_attendance_allowed') === true;

  const rawPeriods = map.get('bell_periods');
  const bellPeriods =
    Array.isArray(rawPeriods) && rawPeriods.length > 0
      ? (rawPeriods as BellPeriod[])
      : DEFAULT_BELL_PERIODS;

  const rawDemo = map.get('demo_clock') as Partial<DemoClockConfig> | undefined;
  const demoClock: DemoClockConfig =
    rawDemo && typeof rawDemo === 'object' && typeof rawDemo.enabled === 'boolean'
      ? {
          enabled: rawDemo.enabled,
          isoTime: typeof rawDemo.isoTime === 'string' ? rawDemo.isoTime : null,
        }
      : { enabled: false, isoTime: null };

  return {
    timezone,
    advanceAttendanceAllowed,
    bellPeriods,
    demoClock,
  };
}

export function getEffectiveNow(demoClock: DemoClockConfig): Date {
  if (demoClock.enabled && demoClock.isoTime) {
    const parsed = new Date(demoClock.isoTime);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}
