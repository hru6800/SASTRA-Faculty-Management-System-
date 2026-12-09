import { and, eq, gte, lte, ne, inArray, or, isNull } from 'drizzle-orm';
import { HttpError } from '../middleware/error.js';
import type { AppDatabase } from '../db/index.js';
import {
  academicHolidays,
  classSessions,
  semesters,
  timetableEntries,
} from '../db/schema.js';

export type ScheduleDatabase = Pick<AppDatabase, 'execute' | 'select' | 'update' | 'insert'>;

export interface TimetableConflictItem {
  type: 'FACULTY_OVERLAP' | 'ROOM_OVERLAP' | 'DUPLICATE' | 'SECTION_CONFLICT';
  message: string;
  conflictingId: string;
}

function timesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  return startA < endB && startB < endA;
}

export async function detectTimetableEntryConflicts(
  db: ScheduleDatabase,
  candidate: {
    semesterId: string;
    facultyId: string;
    subjectOfferingId?: string | null;
    sectionId?: string | null;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    room?: string | null;
  },
  excludeId?: string,
): Promise<TimetableConflictItem[]> {
  if (candidate.endTime <= candidate.startTime) {
    throw new Error('End time must be strictly after start time.');
  }

  const [term] = await db.select().from(semesters).where(eq(semesters.id, candidate.semesterId));
  if (!term) throw new HttpError(400, 'INVALID_SEMESTER', 'Unknown semester.');
  const overlappingTerms = db.select({ id: semesters.id }).from(semesters)
    .where(and(lte(semesters.startDate, term.endDate), gte(semesters.endDate, term.startDate)));
  const baseCond = and(inArray(timetableEntries.semesterId, overlappingTerms),
    eq(timetableEntries.dayOfWeek, candidate.dayOfWeek), eq(timetableEntries.isActive, true),
    excludeId ? ne(timetableEntries.id, excludeId) : undefined);

  const sameDayEntries = await db.select().from(timetableEntries).where(baseCond);
  const conflicts: TimetableConflictItem[] = [];
  const normalizedRoom = candidate.room?.trim().toLowerCase() || '';

  for (const existing of sameDayEntries) {
    if (!timesOverlap(candidate.startTime, candidate.endTime, existing.startTime, existing.endTime)) {
      continue;
    }

    if (
      existing.facultyId === candidate.facultyId &&
      existing.subjectOfferingId === (candidate.subjectOfferingId ?? null) &&
      existing.startTime === candidate.startTime &&
      existing.endTime === candidate.endTime
    ) {
      conflicts.push({
        type: 'DUPLICATE',
        conflictingId: existing.id,
        message: `Duplicate timetable slot (${existing.startTime}-${existing.endTime}).`,
      });
      continue;
    }

    if (existing.facultyId === candidate.facultyId) {
      conflicts.push({
        type: 'FACULTY_OVERLAP',
        conflictingId: existing.id,
        message: `Faculty already scheduled at ${existing.startTime}-${existing.endTime}.`,
      });
    }

    if (
      normalizedRoom &&
      existing.room &&
      existing.room.trim().toLowerCase() === normalizedRoom
    ) {
      conflicts.push({
        type: 'ROOM_OVERLAP',
        conflictingId: existing.id,
        message: `Room ${existing.room} is already booked at ${existing.startTime}-${existing.endTime}.`,
      });
    }

    if (
      candidate.sectionId &&
      existing.sectionId &&
      existing.sectionId === candidate.sectionId
    ) {
      conflicts.push({
        type: 'SECTION_CONFLICT',
        conflictingId: existing.id,
        message: `Student section already has a class at ${existing.startTime}-${existing.endTime}.`,
      });
    }
  }

  return conflicts;
}

export async function detectClassSessionConflicts(
  db: ScheduleDatabase,
  candidate: {
    sessionDate: string;
    facultyId: string;
    subjectOfferingId?: string | null;
    sectionId?: string | null;
    startTime: string;
    endTime: string;
    room?: string | null;
  },
  excludeSessionId?: string,
): Promise<TimetableConflictItem[]> {
  if (candidate.endTime <= candidate.startTime) {
    throw new Error('End time must be strictly after start time.');
  }

  const baseCond = excludeSessionId
    ? and(
        eq(classSessions.sessionDate, candidate.sessionDate),
        eq(classSessions.status, 'SCHEDULED'),
        ne(classSessions.id, excludeSessionId),
      )
    : and(
        eq(classSessions.sessionDate, candidate.sessionDate),
        eq(classSessions.status, 'SCHEDULED'),
      );

  const sameDateSessions = await db.select().from(classSessions).where(baseCond);
  const conflicts: TimetableConflictItem[] = [];
  const normalizedRoom = candidate.room?.trim().toLowerCase() || '';

  for (const existing of sameDateSessions) {
    if (!timesOverlap(candidate.startTime, candidate.endTime, existing.startTime, existing.endTime)) {
      continue;
    }

    if (
      existing.facultyId === candidate.facultyId &&
      existing.subjectOfferingId === (candidate.subjectOfferingId ?? null) &&
      existing.startTime === candidate.startTime &&
      existing.endTime === candidate.endTime
    ) {
      conflicts.push({
        type: 'DUPLICATE',
        conflictingId: existing.id,
        message: `Duplicate class meeting on ${candidate.sessionDate} (${existing.startTime}-${existing.endTime}).`,
      });
      continue;
    }

    if (existing.facultyId === candidate.facultyId) {
      conflicts.push({
        type: 'FACULTY_OVERLAP',
        conflictingId: existing.id,
        message: `Faculty already has a session on ${candidate.sessionDate} (${existing.startTime}-${existing.endTime}).`,
      });
    }

    if (
      normalizedRoom &&
      existing.room &&
      existing.room.trim().toLowerCase() === normalizedRoom
    ) {
      conflicts.push({
        type: 'ROOM_OVERLAP',
        conflictingId: existing.id,
        message: `Room ${existing.room} is already occupied on ${candidate.sessionDate} (${existing.startTime}-${existing.endTime}).`,
      });
    }

    if (
      candidate.sectionId &&
      existing.sectionId &&
      existing.sectionId === candidate.sectionId
    ) {
      conflicts.push({
        type: 'SECTION_CONFLICT',
        conflictingId: existing.id,
        message: `Student section already has a meeting on ${candidate.sessionDate} (${existing.startTime}-${existing.endTime}).`,
      });
    }
  }

  return conflicts;
}

export function enumerateDatesUtc(startDate: string, endDate: string): Array<{
  dateStr: string;
  isoDayOfWeek: number;
}> {
  const result: Array<{ dateStr: string; isoDayOfWeek: number }> = [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const cur = new Date(Date.UTC(sy!, sm! - 1, sd!));
  const end = new Date(Date.UTC(ey!, em! - 1, ed!));

  while (cur <= end) {
    const isoDay = cur.getUTCDay() === 0 ? 7 : cur.getUTCDay();
    result.push({
      dateStr: cur.toISOString().slice(0, 10),
      isoDayOfWeek: isoDay,
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

export async function generateSessionsFromTimetable(
  db: ScheduleDatabase,
  params: {
    semesterId: string;
    facultyId?: string | null;
    startDate: string;
    endDate: string;
    overrideReason?: string | null;
  },
): Promise<{ createdCount: number; skippedHolidayCount: number; skippedExistingCount: number }> {
  const [term] = await db.select().from(semesters).where(eq(semesters.id, params.semesterId));
  if (!term || params.startDate < term.startDate || params.endDate > term.endDate) {
    throw new HttpError(400, 'OUTSIDE_SEMESTER', 'Select a date range within the semester.');
  }
  const entryCond = params.facultyId
    ? and(
        eq(timetableEntries.semesterId, params.semesterId),
        eq(timetableEntries.facultyId, params.facultyId),
        eq(timetableEntries.isActive, true),
      )
    : and(
        eq(timetableEntries.semesterId, params.semesterId),
        eq(timetableEntries.isActive, true),
      );

  const entries = await db.select().from(timetableEntries).where(entryCond);
  if (entries.length === 0) {
    return { createdCount: 0, skippedHolidayCount: 0, skippedExistingCount: 0 };
  }

  const holidayRows = await db
    .select()
    .from(academicHolidays)
    .where(
      and(
        or(isNull(academicHolidays.academicYearId), eq(academicHolidays.academicYearId, term.academicYearId)),
        gte(academicHolidays.holidayDate, params.startDate),
        lte(academicHolidays.holidayDate, params.endDate),
      ),
    );
  const holidaySet = new Set(holidayRows.map((h) => h.holidayDate));

  const existingRows = await db
    .select({
      timetableEntryId: classSessions.timetableEntryId,
      sessionDate: classSessions.sessionDate,
    })
    .from(classSessions)
    .where(
      and(
        eq(classSessions.semesterId, params.semesterId),
        eq(classSessions.sessionKind, 'REGULAR'),
        gte(classSessions.sessionDate, params.startDate),
        lte(classSessions.sessionDate, params.endDate),
      ),
    );

  const existingKeys = new Set(
    existingRows
      .filter((r) => r.timetableEntryId)
      .map((r) => `${r.timetableEntryId}::${r.sessionDate}`),
  );

  // Exceptions may already occupy a slot when a rule is generated for the first time.
  const datedExceptions = await db.select().from(classSessions).where(and(
    ne(classSessions.sessionKind, 'REGULAR'), eq(classSessions.status, 'SCHEDULED'),
    gte(classSessions.sessionDate, params.startDate), lte(classSessions.sessionDate, params.endDate)));
  const dates = enumerateDatesUtc(params.startDate, params.endDate);
  const toInsert: Array<typeof classSessions.$inferInsert> = [];
  let skippedHolidayCount = 0;
  let skippedExistingCount = 0;

  for (const d of dates) {
    if (holidaySet.has(d.dateStr)) {
      skippedHolidayCount++;
      continue;
    }
    const dayEntries = entries.filter((e) => e.dayOfWeek === d.isoDayOfWeek);
    for (const entry of dayEntries) {
      const key = `${entry.id}::${d.dateStr}`;
      if (existingKeys.has(key)) {
        skippedExistingCount++;
        continue;
      }
      const conflict = datedExceptions.find(s => s.sessionDate === d.dateStr &&
        timesOverlap(entry.startTime, entry.endTime, s.startTime, s.endTime) &&
        (s.facultyId === entry.facultyId || (entry.sectionId && entry.sectionId === s.sectionId) ||
          (entry.room?.trim() && entry.room.trim().toLowerCase() === s.room?.trim().toLowerCase())));
      if (conflict && !params.overrideReason) {
        throw new HttpError(409, 'TIMETABLE_CONFLICT',
          `A dated meeting already occupies ${d.dateStr} ${entry.startTime}–${entry.endTime}.`);
      }
      toInsert.push({
        overrideReason: conflict ? params.overrideReason : null,
        timetableEntryId: entry.id,
        academicYearId: entry.academicYearId,
        semesterId: entry.semesterId,
        facultyId: entry.facultyId,
        subjectOfferingId: entry.subjectOfferingId,
        sectionId: entry.sectionId,
        entryType: entry.entryType,
        title: entry.title,
        sessionDate: d.dateStr,
        periodLabel: entry.periodLabel,
        startTime: entry.startTime,
        endTime: entry.endTime,
        room: entry.room,
        sessionKind: 'REGULAR',
        status: 'SCHEDULED',
      });
    }
  }

  let createdCount = 0;
  for (let offset = 0; offset < toInsert.length; offset += 250) {
    const created = await db.insert(classSessions).values(toInsert.slice(offset, offset + 250))
      .onConflictDoNothing().returning();
    createdCount += created.length;
  }

  return {
    createdCount,
    skippedHolidayCount,
    skippedExistingCount: skippedExistingCount + toInsert.length - createdCount,
  };
}
