import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarPlus, Plus, Trash2 } from 'lucide-react';
import type { BellPeriod } from '@sastra/shared';
import { ApiClientError, apiRequest } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { AppShell } from '../../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Label,
  Select,
} from '../../components/ui/Primitives';

interface TimetableEntryRow {
  id: string;
  facultyName: string;
  facultyCode: string;
  subjectCode: string | null;
  subjectName: string | null;
  programCode: string | null;
  sectionName: string | null;
  entryType: string;
  title: string | null;
  dayOfWeek: number;
  periodLabel: string | null;
  startTime: string;
  endTime: string;
  room: string | null;
  isLab: boolean;
}

interface AdminOptions {
  periods: BellPeriod[];
  semesters: Array<{ id: string; academicYearId: string; code: string; name: string; isCurrent: boolean; startDate: string; endDate: string }>;
  faculty: Array<{ id: string; facultyCode: string; fullName: string }>;
  offerings: Array<{
    id: string;
    subjectCode: string;
    subjectName: string;
    programCode: string;
    sectionName: string;
    semesterId: string;
  }>;
  holidays: Array<{ id: string; holidayDate: string; name: string }>;
}

const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export function AdminTimetablePage() {
  const { showToast } = useToast();
  const [entries, setEntries] = useState<TimetableEntryRow[]>([]);
  const [weeklyHours, setWeeklyHours] = useState(0);
  const [options, setOptions] = useState<AdminOptions | null>(null);
  const [selectedFacultyFilter, setSelectedFacultyFilter] = useState('');

  const [oneTime, setOneTime] = useState(false);
  const [sessionDate, setSessionDate] = useState('');
  const [entryForm, setEntryForm] = useState({
    academicYearId: '',
    semesterId: '',
    facultyId: '',
    subjectOfferingId: '',
    entryType: 'TEACHING' as 'TEACHING' | 'MENTOR_MEETING',
    title: '',
    dayOfWeek: '1',
    periodLabel: 'P1',
    startTime: '08:45',
    endTime: '09:45',
    room: '',
    isLab: false,
    overrideReason: '',
  });
  const [conflictPrompt, setConflictPrompt] = useState<string | null>(null);

  const [genForm, setGenForm] = useState({
    semesterId: '',
    facultyId: '',
    startDate: '',
    endDate: '',
    overrideReason: '',
  });

  const [holidayForm, setHolidayForm] = useState({
    holidayDate: '',
    name: '',
  });

  const loadAll = useCallback(
    async (facultyFilter = selectedFacultyFilter) => {
      try {
        const [config, semRes, facRes, offRes, holRes, entRes] = await Promise.all([
          apiRequest<{ bellPeriods: BellPeriod[] }>('/timetable/config'),
          apiRequest<{ items: AdminOptions['semesters'] }>('/admin/semesters'),
          apiRequest<{ items: Array<{ profileId: string | null; facultyCode: string; fullName: string }> }>('/admin/faculty'),
          apiRequest<{ items: AdminOptions['offerings'] }>('/admin/offerings'),
          apiRequest<{ items: AdminOptions['holidays'] }>('/timetable/admin/holidays'),
          apiRequest<{ items: TimetableEntryRow[]; weeklyTeachingHours: number }>(
            facultyFilter
              ? `/timetable/entries?facultyId=${facultyFilter}`
              : '/timetable/entries',
          ),
        ]);

        const validFac = facRes.items
          .filter((f) => f.profileId)
          .map((f) => ({
            id: f.profileId!,
            facultyCode: f.facultyCode,
            fullName: f.fullName,
          }));

        const term = semRes.items.find(t => t.isCurrent) ?? semRes.items[0];
        setOptions({
          periods: config.bellPeriods,
          semesters: semRes.items,
          faculty: validFac,
          offerings: offRes.items,
          holidays: holRes.items,
        });
        setEntries(entRes.items);
        setWeeklyHours(entRes.weeklyTeachingHours);

        setEntryForm((p) => ({
          ...p,
          academicYearId: p.academicYearId || term?.academicYearId || '',
          semesterId: p.semesterId || term?.id || '',
          facultyId: p.facultyId || validFac[0]?.id || '',
          subjectOfferingId: p.subjectOfferingId || offRes.items.find(o => o.semesterId === term?.id)?.id || '',
        }));
        setGenForm((p) => ({
          ...p,
          startDate: p.startDate || term?.startDate || '',
          endDate: p.endDate || term?.endDate || '',
          semesterId: p.semesterId || term?.id || '',
        }));
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Failed to load setup data');
      }
    },
    [selectedFacultyFilter, showToast],
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setConflictPrompt(null);
    if (entryForm.endTime <= entryForm.startTime) {
      showToast('error', 'End time must be after start time.');
      return;
    }
    try {
      await apiRequest(oneTime ? '/timetable/admin/sessions/extra' : '/timetable/admin/entries', {
        method: 'POST',
        body: {
          ...entryForm,
          sessionDate: oneTime ? sessionDate : undefined,
          dayOfWeek: Number(entryForm.dayOfWeek),
          subjectOfferingId:
            entryForm.entryType === 'TEACHING' ? entryForm.subjectOfferingId : null,
          title: entryForm.title || (entryForm.entryType === 'MENTOR_MEETING' ? 'Mentor Meeting' : null),
          overrideReason: entryForm.overrideReason.trim() || null,
        },
      });
      showToast('success', oneTime ? 'Extra class scheduled.' : 'Timetable rule saved.');
      setEntryForm((p) => ({ ...p, overrideReason: '' }));
      await loadAll();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setConflictPrompt(err.message);
      } else {
        showToast('error', err instanceof Error ? err.message : 'Failed to save rule');
      }
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{
        createdCount: number;
        skippedHolidayCount: number;
        skippedExistingCount: number;
      }>('/timetable/admin/generate-sessions', {
        method: 'POST',
        body: {
          ...genForm,
          overrideReason: genForm.overrideReason.trim() || null,
          facultyId: genForm.facultyId || null,
        },
      });
      showToast(
        'success',
        `Generated ${res.createdCount} sessions (skipped ${res.skippedHolidayCount} holiday days, ${res.skippedExistingCount} existing).`,
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Generation failed');
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/timetable/admin/holidays', {
        method: 'POST',
        body: {
          academicYearId: null,
          holidayDate: holidayForm.holidayDate,
          name: holidayForm.name,
        },
      });
      showToast('success', 'Holiday recorded; regular sessions on that date cancelled.');
      setHolidayForm({ holidayDate: '', name: '' });
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to add holiday');
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Add Recurring Rule */}
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Schedule a class or meeting
            </h2>
            <p className="text-xs text-slate-500">
              Validates end after start, faculty overlap, room overlap, and duplicate slots.
              Overrides require an explanation and write an audit log.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateEntry} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <Label htmlFor="adm-frequency">Schedule</Label>
                <Select id="adm-frequency" value={oneTime ? 'once' : 'weekly'} onChange={e => {
                  setOneTime(e.target.value === 'once'); setConflictPrompt(null);
                  setEntryForm({ ...entryForm, overrideReason: '' });
                }}>
                  <option value="weekly">Recurring weekly</option>
                  <option value="once">One-time extra class</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="adm-tt-fac">Faculty</Label>
                <Select
                  id="adm-tt-fac"
                  value={entryForm.facultyId}
                  onChange={(e) => setEntryForm({ ...entryForm, facultyId: e.target.value })}
                >
                  {options?.faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.facultyCode} — {f.fullName}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="adm-tt-sem">Semester</Label>
                <Select
                  id="adm-tt-sem"
                  value={entryForm.semesterId}
                  onChange={e => {
                    const semesterId = e.target.value;
                    setEntryForm({ ...entryForm, semesterId,
                      academicYearId: options?.semesters.find(t => t.id === semesterId)?.academicYearId || '',
                      subjectOfferingId: options?.offerings.find(o => o.semesterId === semesterId)?.id || '' });
                  }}
                >
                  {options?.semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="adm-tt-type">Entry Type</Label>
                <Select
                  id="adm-tt-type"
                  value={entryForm.entryType}
                  onChange={(e) =>
                    setEntryForm({
                      ...entryForm,
                      entryType: e.target.value as 'TEACHING' | 'MENTOR_MEETING',
                    })
                  }
                >
                  <option value="TEACHING">Teaching Class</option>
                  <option value="MENTOR_MEETING">Mentor Meeting (Non-Teaching)</option>
                </Select>
              </div>
              {oneTime ? <div>
                <Label htmlFor="adm-session-date">Class date</Label>
                <Input required id="adm-session-date" type="date" value={sessionDate} onChange={e => setSessionDate(e.target.value)} />
              </div> : <div>
                <Label htmlFor="adm-tt-day">Day of Week</Label>
                <Select
                  id="adm-tt-day"
                  value={entryForm.dayOfWeek}
                  onChange={(e) => setEntryForm({ ...entryForm, dayOfWeek: e.target.value })}
                >
                  {Object.entries(DAY_NAMES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>}

              {entryForm.entryType === 'TEACHING' ? (
                <div className="sm:col-span-2">
                  <Label htmlFor="adm-tt-off">Subject Offering &amp; Section</Label>
                  <Select
                    id="adm-tt-off" required
                    value={entryForm.subjectOfferingId}
                    onChange={(e) =>
                      setEntryForm({ ...entryForm, subjectOfferingId: e.target.value })
                    }
                  >
                    {options?.offerings.filter(o => o.semesterId === entryForm.semesterId).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.subjectCode} ({o.subjectName}) · {o.programCode} {o.sectionName}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : (
                <div className="sm:col-span-2">
                  <Label htmlFor="adm-tt-title">Meeting Title</Label>
                  <Input
                    id="adm-tt-title"
                    placeholder="Mentor Meeting"
                    value={entryForm.title}
                    onChange={(e) => setEntryForm({ ...entryForm, title: e.target.value })}
                  />
                </div>
              )}

              <div>
                <Label htmlFor="adm-tt-start">Start Time</Label>
                <Input
                  id="adm-tt-start"
                  type="time"
                  required
                  value={entryForm.startTime}
                  onChange={(e) => setEntryForm({ ...entryForm, startTime: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="adm-tt-end">End Time</Label>
                <Input
                  id="adm-tt-end"
                  type="time"
                  required
                  value={entryForm.endTime}
                  onChange={(e) => setEntryForm({ ...entryForm, endTime: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="adm-tt-period">Period Label</Label>
                <Input
                  id="adm-tt-period"
                  list="bell-periods"
                  placeholder="P1 or P3+P4"
                  value={entryForm.periodLabel}
                  onChange={e => {
                    const period = options?.periods.find(p => p.code === e.target.value);
                    setEntryForm({ ...entryForm, periodLabel: e.target.value,
                      startTime: period?.startTime ?? entryForm.startTime, endTime: period?.endTime ?? entryForm.endTime });
                  }}
                />
              </div>
              <datalist id="bell-periods">{options?.periods.filter(p => !p.isBreak).map(p => <option key={p.code} value={p.code}>{p.startTime}–{p.endTime}</option>)}</datalist>
              <div>
                <Label htmlFor="adm-tt-room">Room</Label>
                <Input
                  id="adm-tt-room"
                  placeholder="VKJ-103"
                  value={entryForm.room}
                  onChange={(e) => setEntryForm({ ...entryForm, room: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2 flex items-end justify-between gap-2">
                {conflictPrompt ? (
                  <div className="flex-1">
                    <Label htmlFor="adm-tt-override">Override Reason Required</Label>
                    <Input
                      id="adm-tt-override"
                      required
                      placeholder="Explain why conflict override is authorized"
                      value={entryForm.overrideReason}
                      onChange={(e) =>
                        setEntryForm({ ...entryForm, overrideReason: e.target.value })
                      }
                    />
                  </div>
                ) : (
                  <div />
                )}
                <Button type="submit">
                  <Plus className="h-4 w-4" />
                  <span>{conflictPrompt ? 'Override & Save' : 'Add Slot'}</span>
                </Button>
              </div>
            </form>

            {conflictPrompt && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  <strong>Conflict Detected:</strong> {conflictPrompt} Enter an override
                  reason above and click &ldquo;Override &amp; Save&rdquo; to log an
                  authorized override.
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Generate Dated Sessions & Holidays */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Generate Dated Class Sessions
              </h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleGenerate} className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="gen-sem">Semester</Label>
                  <Select
                    id="gen-sem"
                    value={genForm.semesterId}
                    onChange={e => {
                      const term = options?.semesters.find(t => t.id === e.target.value);
                      if (term) setGenForm({ ...genForm, semesterId: term.id, startDate: term.startDate, endDate: term.endDate });
                    }}
                  >
                    {options?.semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="gen-fac">Faculty (Optional)</Label>
                  <Select
                    id="gen-fac"
                    value={genForm.facultyId}
                    onChange={(e) => setGenForm({ ...genForm, facultyId: e.target.value })}
                  >
                    <option value="">All Faculty</option>
                    {options?.faculty.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.facultyCode} — {f.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="gen-start">Start Date</Label>
                  <Input
                    id="gen-start"
                    type="date"
                    required
                    value={genForm.startDate}
                    onChange={(e) => setGenForm({ ...genForm, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="gen-end">End Date</Label>
                  <Input
                    id="gen-end"
                    type="date"
                    required
                    value={genForm.endDate}
                    onChange={(e) => setGenForm({ ...genForm, endDate: e.target.value })}
                  />
                </div>
                <div className="col-span-2">
                  <Label htmlFor="gen-reason">Override reason for a dated conflict (optional)</Label>
                  <Input id="gen-reason" value={genForm.overrideReason} onChange={e => setGenForm({ ...genForm, overrideReason: e.target.value })} />
                </div>
                <div className="col-span-2">
                  <Button type="submit">
                    <CalendarPlus className="h-4 w-4" />
                    <span>Generate Sessions</span>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Institutional Holidays
              </h2>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleAddHoliday} className="flex flex-wrap gap-2 items-end">
                <div>
                  <Label htmlFor="hol-date">Date</Label>
                  <Input
                    id="hol-date"
                    type="date"
                    required
                    value={holidayForm.holidayDate}
                    onChange={(e) =>
                      setHolidayForm({ ...holidayForm, holidayDate: e.target.value })
                    }
                  />
                </div>
                <div className="flex-1 min-w-[160px]">
                  <Label htmlFor="hol-name">Holiday Name</Label>
                  <Input
                    id="hol-name"
                    required
                    placeholder="University Holiday"
                    value={holidayForm.name}
                    onChange={(e) =>
                      setHolidayForm({ ...holidayForm, name: e.target.value })
                    }
                  />
                </div>
                <Button type="submit" size="sm">
                  Add Holiday
                </Button>
              </form>
              <ul className="divide-y divide-slate-100 text-xs">
                {!options?.holidays.length ? (
                  <li className="py-2 text-slate-400">No holidays configured.</li>
                ) : (
                  options.holidays.map((h) => (
                    <li key={h.id} className="flex justify-between py-2">
                      <span className="font-mono">{h.holidayDate}</span>
                      <span className="font-medium text-slate-800">{h.name}</span>
                    </li>
                  ))
                )}
              </ul>
            </CardContent>
          </Card>
        </div>

        {/* Recurring Entries Table */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Configured Weekly Timetable Rules ({entries.length})
              </h2>
              <p className="text-xs text-slate-500">
                Weekly Teaching Hours (excluding Mentor Meetings):{' '}
                <strong>{weeklyHours} hrs</strong>
              </p>
            </div>
            <div className="w-64">
              <Select
                aria-label="Filter recurring entries by faculty"
                value={selectedFacultyFilter}
                onChange={(e) => {
                  setSelectedFacultyFilter(e.target.value);
                  void loadAll(e.target.value);
                }}
              >
                <option value="">All Faculty</option>
                {options?.faculty.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.facultyCode} — {f.fullName}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Day &amp; Period</th>
                  <th className="px-4 py-3">Faculty</th>
                  <th className="px-4 py-3">Course / Activity</th>
                  <th className="px-4 py-3">Section &amp; Room</th>
                  <th className="px-4 py-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2.5 font-mono">
                      <div>{DAY_NAMES[row.dayOfWeek] ?? row.dayOfWeek}</div>
                      <div className="text-slate-500">
                        {row.periodLabel ? `${row.periodLabel} · ` : ''}
                        {row.startTime}–{row.endTime}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {row.facultyName} ({row.facultyCode})
                    </td>
                    <td className="px-4 py-2.5">
                      {row.subjectCode ? (
                        <span className="font-semibold">
                          {row.subjectCode} — {row.subjectName}
                        </span>
                      ) : (
                        <Badge variant="neutral">{row.title || row.entryType}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {row.sectionName || 'Non-teaching'} · {row.room || 'TBA'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await apiRequest(`/timetable/admin/entries/${row.id}`, {
                            method: 'DELETE',
                          });
                          showToast('success', 'Timetable rule disabled.');
                          await loadAll();
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
