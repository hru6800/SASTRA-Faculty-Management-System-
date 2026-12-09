import { Link } from 'react-router-dom';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  List,
  MapPin,
  X,
} from 'lucide-react';
import type {
  BellPeriod,
  ClassSessionDTO,
  DemoClockConfig,
} from '@sastra/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../lib/api';
import { DemoClockBar } from '../components/DemoClockBar';
import { SessionStatusBadges } from '../components/SessionStatusBadge';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Label,
  Select,
  Skeleton,
} from '../components/ui/Primitives';

interface FilterOptions {
  academicYears: Array<{ id: string; label: string }>;
  semesters: Array<{ id: string; code: string; name: string }>;
  programs: Array<{ id: string; code: string }>;
  sections: Array<{ id: string; name: string; semesterId: string; programId: string }>;
  subjects: Array<{ id: string; code: string; name: string }>;
  faculty: Array<{ id: string; facultyCode: string; fullName: string }>;
}

function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const isoDay = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay();
  dt.setUTCDate(dt.getUTCDate() - (isoDay - 1));
  return dt.toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function TimetablePage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState<'week' | 'day' | 'list'>('week');
  const [weekStart, setWeekStart] = useState<string>('');
  const [selectedDay, setSelectedDay] = useState<string>('');

  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [filters, setFilters] = useState({
    academicYearId: '',
    programId: '',
    subjectId: '',
    semesterId: '',
    sectionId: '',
    facultyId: '',
  });

  const [sessions, setSessions] = useState<ClassSessionDTO[]>([]);
  const [bellPeriods, setBellPeriods] = useState<BellPeriod[]>([]);
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [localNowDate, setLocalNowDate] = useState('');
  const [localNowTime, setLocalNowTime] = useState('');
  const [demoClock, setDemoClock] = useState<DemoClockConfig>({
    enabled: false,
    isoTime: null,
  });
  const [weeklyTeachingHours, setWeeklyTeachingHours] = useState(0);
  const [loading, setLoading] = useState(true);

  const [selectedSession, setSelectedSession] = useState<ClassSessionDTO | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [rescheduleForm, setRescheduleForm] = useState({
    newDate: '',
    newStartTime: '',
    newEndTime: '',
    newRoom: '',
    reason: '',
    overrideReason: '',
  });
  const [actionBusy, setActionBusy] = useState(false);

  const initConfig = useCallback(async () => {
    const [cfg, opts] = await Promise.all([
      apiRequest<{
        timezone: string;
        bellPeriods: BellPeriod[];
        demoClock: DemoClockConfig;
        localNowDate: string;
        localNowTime: string;
      }>('/timetable/config'),
      apiRequest<FilterOptions>('/timetable/filter-options'),
    ]);
    setTimezone(cfg.timezone);
    setBellPeriods(cfg.bellPeriods);
    setDemoClock(cfg.demoClock);
    setLocalNowDate(cfg.localNowDate);
    setLocalNowTime(cfg.localNowTime);
    setOptions(opts);
    setWeekStart((prev) => prev || getMondayOfWeek(cfg.localNowDate));
    setSelectedDay((prev) => prev || cfg.localNowDate);
  }, []);

  const requestId = useRef(0);
  const loadSessions = useCallback(async (silent = false) => {
    if (!weekStart) return;
    const id = ++requestId.current;
    if (!silent) setLoading(true);
    try {
      const start = viewMode === 'day' ? selectedDay || weekStart : weekStart;
      const end = viewMode === 'day' ? selectedDay || weekStart : addDays(weekStart, 6);
      const params = new URLSearchParams({ startDate: start, endDate: end });
      if (filters.academicYearId) params.set('academicYearId', filters.academicYearId);
      if (filters.programId) params.set('programId', filters.programId);
      if (filters.subjectId) params.set('subjectId', filters.subjectId);
      if (filters.semesterId) params.set('semesterId', filters.semesterId);
      if (filters.sectionId) params.set('sectionId', filters.sectionId);
      if (filters.facultyId) params.set('facultyId', filters.facultyId);

      const res = await apiRequest<{
        timezone: string;
        localNowDate: string;
        localNowTime: string;
        demoClock: DemoClockConfig;
        bellPeriods: BellPeriod[];
        weeklyTeachingHours: number;
        sessions: ClassSessionDTO[];
      }>(`/timetable/sessions?${params.toString()}`);

      if (id !== requestId.current) return;
      setTimezone(res.timezone);
      setLocalNowDate(res.localNowDate);
      setLocalNowTime(res.localNowTime);
      setDemoClock(res.demoClock);
      setBellPeriods(res.bellPeriods);
      setWeeklyTeachingHours(res.weeklyTeachingHours);
      setSessions(res.sessions);
      setSelectedSession(previous => previous ? res.sessions.find(s => s.id === previous.id) ?? null : null);
    } catch (err) {
      if (id === requestId.current) showToast('error', err instanceof Error ? err.message : 'Failed to load timetable');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [weekStart, selectedDay, viewMode, filters, showToast]);

  useEffect(() => {
    const refresh = (event: StorageEvent) => { if (event.key === 'attendance-updated') void loadSessions(); };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [loadSessions]);

  useEffect(() => {
    void initConfig().catch(err => {
      setLoading(false);
      showToast('error', err instanceof Error ? err.message : 'Failed to load timetable settings');
    });
  }, [initConfig, showToast]);

  useEffect(() => {
    if (weekStart) {
      void loadSessions();
    }
  }, [weekStart, loadSessions]);

  useEffect(() => {
    if (!weekStart || demoClock.enabled) return;
    const interval = window.setInterval(() => void loadSessions(true), 15_000);
    return () => window.clearInterval(interval);
  }, [weekStart, demoClock.enabled, loadSessions]);

  const handleDemoChanged = async () => {
    const cfg = await apiRequest<{
      localNowDate: string;
      localNowTime: string;
      demoClock: DemoClockConfig;
    }>('/timetable/config');
    setWeekStart(getMondayOfWeek(cfg.localNowDate));
    setSelectedDay(cfg.localNowDate);
    if (weekStart === getMondayOfWeek(cfg.localNowDate) && selectedDay === cfg.localNowDate) await loadSessions();
  };

  const openSessionModal = (session: ClassSessionDTO) => {
    setSelectedSession(session);
    setCancelReason('');
    setRescheduleForm({
      newDate: session.sessionDate,
      newStartTime: session.startTime,
      newEndTime: session.endTime,
      newRoom: session.room || '',
      reason: '',
      overrideReason: '',
    });
  };

  const handleCancelSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    setActionBusy(true);
    try {
      await apiRequest(`/timetable/admin/sessions/${selectedSession.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason },
      });
      showToast('success', 'Class session cancelled.');
      setSelectedSession(null);
      await loadSessions();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to cancel session');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRescheduleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    setActionBusy(true);
    try {
      await apiRequest(`/timetable/admin/sessions/${selectedSession.id}/reschedule`, {
        method: 'POST',
        body: {
          newDate: rescheduleForm.newDate,
          newStartTime: rescheduleForm.newStartTime,
          newEndTime: rescheduleForm.newEndTime,
          newRoom: rescheduleForm.newRoom || null,
          reason: rescheduleForm.reason,
          overrideReason: rescheduleForm.overrideReason || null,
        },
      });
      showToast('success', 'Class session rescheduled.');
      setSelectedSession(null);
      await loadSessions();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Reschedule failed');
    } finally {
      setActionBusy(false);
    }
  };

  const weekDates = weekStart
    ? WEEKDAY_LABELS.map((label, idx) => ({
        label,
        dateStr: addDays(weekStart, idx),
      }))
    : [];

  return (
    <AppShell>
      <div className="space-y-5">
        {localNowDate && (
          <DemoClockBar
            timezone={timezone}
            localNowDate={localNowDate}
            localNowTime={localNowTime}
            demoClock={demoClock}
            onChanged={handleDemoChanged}
          />
        )}

        {/* Controls & Filters */}
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!weekStart}
                  onClick={() => {
                    const prev = addDays(weekStart, -7);
                    setWeekStart(prev);
                    setSelectedDay(addDays(selectedDay || weekStart, -7));
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Prev Week</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (localNowDate) {
                      setWeekStart(getMondayOfWeek(localNowDate));
                      setSelectedDay(localNowDate);
                    }
                  }}
                >
                  Today ({localNowDate})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!weekStart}
                  onClick={() => {
                    const next = addDays(weekStart, 7);
                    setWeekStart(next);
                    setSelectedDay(addDays(selectedDay || weekStart, 7));
                  }}
                >
                  <span>Next Week</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
                {(user?.role === 'FACULTY' || filters.facultyId) && <Badge variant="navy">
                  Weekly Teaching Load: {weeklyTeachingHours} hrs
                </Badge>}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant={viewMode === 'week' ? 'primary' : 'outline'}
                  onClick={() => setViewMode('week')}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Week</span>
                </Button>
                <Button
                  size="sm"
                  variant={viewMode === 'day' ? 'primary' : 'outline'}
                  onClick={() => setViewMode('day')}
                >
                  <span>Day</span>
                </Button>
                <Button
                  size="sm"
                  variant={viewMode === 'list' ? 'primary' : 'outline'}
                  onClick={() => setViewMode('list')}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>List</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              {([
                ['academicYearId', 'Academic year', options?.academicYears.map(y => ({ id: y.id, label: y.label }))],
                ['programId', 'Program', options?.programs.map(p => ({ id: p.id, label: p.code }))],
                ['subjectId', 'Subject', options?.subjects.map(s => ({ id: s.id, label: s.code + ' · ' + s.name }))],
              ] as const).map(([key, label, items]) => (
                <div key={key}>
                  <Label htmlFor={key}>{label}</Label>
                  <Select id={key} value={filters[key]} onChange={e => setFilters({ ...filters, [key]: e.target.value })}>
                    <option value="">All</option>
                    {items?.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </Select>
                </div>
              ))}
              <div>
                <Label htmlFor="tt-sem">Semester</Label>
                <Select
                  id="tt-sem"
                  value={filters.semesterId}
                  onChange={(e) => setFilters({ ...filters, semesterId: e.target.value })}
                >
                  <option value="">All Semesters</option>
                  {options?.semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="tt-sec">Section</Label>
                <Select
                  id="tt-sec"
                  value={filters.sectionId}
                  onChange={(e) => setFilters({ ...filters, sectionId: e.target.value })}
                >
                  <option value="">All Sections</option>
                  {options?.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              {user?.role === 'ADMIN' && (
                <div>
                  <Label htmlFor="tt-fac">Faculty (Admin)</Label>
                  <Select
                    id="tt-fac"
                    value={filters.facultyId}
                    onChange={(e) => setFilters({ ...filters, facultyId: e.target.value })}
                  >
                    <option value="">All Faculty</option>
                    {options?.faculty.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.facultyCode} — {f.fullName}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              {viewMode === 'day' && (
                <div>
                  <Label htmlFor="tt-day">Focus Day</Label>
                  <Input
                    id="tt-day"
                    type="date"
                    value={selectedDay}
                    onChange={(e) => {
                      if (e.target.value) { setSelectedDay(e.target.value); setWeekStart(getMondayOfWeek(e.target.value)); }
                    }}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Timetable Content */}
        {loading ? (
          <Card>
            <CardContent className="p-6 space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </CardContent>
          </Card>
        ) : viewMode === 'week' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-7">
            {weekDates.map((day) => {
              const daySessions = sessions.filter((s) => s.sessionDate === day.dateStr);
              const isToday = day.dateStr === localNowDate;
              return (
                <Card
                  key={day.dateStr}
                  className={isToday ? 'border-navy-700 ring-1 ring-navy-700/20' : undefined}
                >
                  <CardHeader
                    className={`py-3 px-4 ${
                      isToday ? 'bg-navy-900 text-white' : 'bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{day.label}</span>
                      <span
                        className={`font-mono text-xs ${
                          isToday ? 'text-blue-200' : 'text-slate-500'
                        }`}
                      >
                        {day.dateStr}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="p-3 space-y-2.5">
                    {daySessions.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">No sessions</p>
                    ) : (
                      daySessions.map((session) => {
                        const st = session.derivedStatus;
                        const boxClass = st.isCurrent
                          ? st.isRedPending
                            ? 'border-2 border-indigo-600 border-l-4 border-l-red-600 bg-indigo-50/60'
                            : 'border-2 border-indigo-600 bg-indigo-50/60'
                          : st.isRedPending
                            ? 'border border-red-300 border-l-4 border-l-red-600 bg-red-50/40'
                            : st.attendanceTone === 'green'
                              ? 'border border-emerald-200 bg-emerald-50/40'
                              : st.classStatus === 'CANCELLED' ||
                                  st.classStatus === 'RESCHEDULED'
                                ? 'border border-slate-200 bg-slate-100 opacity-80'
                                : 'border border-slate-200 bg-white';

                        return (
                          <button
                            key={session.id}
                            type="button"
                            onClick={() => openSessionModal(session)}
                            className={`w-full text-left rounded-md p-2.5 transition-shadow hover:shadow-sm cursor-pointer space-y-1.5 ${boxClass}`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[11px] font-mono text-slate-600">
                              <span>
                                {session.periodLabel ? `${session.periodLabel} · ` : ''}
                                {session.startTime}–{session.endTime}
                              </span>
                              {session.hasConflict && (
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                              )}
                            </div>
                            <div className="text-xs font-bold text-slate-900">
                              {session.subjectCode
                                ? `${session.subjectCode} — ${session.subjectName}`
                                : session.title || 'Meeting'}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {session.sectionName
                                ? `${session.programCode} · ${session.sectionName}`
                                : 'Non-teaching'}
                              {session.room ? ` · ${session.room}` : ''}
                            </div>
                            {session.title && session.subjectCode && <div className="text-xs">{session.title}</div>}
                            <SessionStatusBadges status={st} compact />
                          </button>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                {viewMode === 'day'
                  ? `Schedule for ${selectedDay}`
                  : `Sessions (${weekStart} to ${addDays(weekStart, 6)})`}
              </h2>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {sessions.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No class sessions match the selected filters.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Date &amp; Time</th>
                      <th className="px-4 py-3">Subject / Activity</th>
                      <th className="px-4 py-3">Section &amp; Room</th>
                      <th className="px-4 py-3">Faculty</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sessions.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => openSessionModal(s)}
                        className={s.derivedStatus.isCurrent ? "bg-indigo-50 border-l-4 border-indigo-600 cursor-pointer" : "hover:bg-slate-50 cursor-pointer"}
                      >
                        <td className="px-4 py-3 font-mono whitespace-nowrap">
                          <div>{s.sessionDate}</div>
                          <div className="text-slate-500">
                            {s.periodLabel ? `${s.periodLabel} · ` : ''}
                            {s.startTime}–{s.endTime}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {s.subjectCode
                            ? `${s.subjectCode} — ${s.subjectName}`
                            : s.title}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.sectionName ? `${s.programCode} · ${s.sectionName}` : 'Non-teaching'} · {s.room || 'TBA'}
                        </td>
                        <td className="px-4 py-3">{s.facultyName}</td>
                        <td className="px-4 py-3">
                          <SessionStatusBadges status={s.derivedStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        )}

        {/* Configurable Bell Periods Reference */}
        {bellPeriods.length > 0 && (
          <Card>
            <CardHeader className="py-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Institutional Bell Schedule ({timezone})
              </h3>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2 pt-0 pb-4">
              {bellPeriods.map((p) => (
                <Badge key={p.code} variant={p.isBreak ? 'neutral' : 'navy'}>
                  {p.code}: {p.startTime}–{p.endTime}
                </Badge>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Session Details Drawer/Modal */}
      {selectedSession && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {selectedSession.subjectCode
                    ? `${selectedSession.subjectCode} — ${selectedSession.subjectName}`
                    : selectedSession.title || 'Class Session'}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedSession.sessionDate} · {selectedSession.startTime}–
                  {selectedSession.endTime} ({selectedSession.sessionKind})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close session details"
                onClick={() => setSelectedSession(null)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <SessionStatusBadges status={selectedSession.derivedStatus} />
            {selectedSession.derivedStatus.requiresAttendance && <Link className="inline-block font-semibold text-indigo-700 underline" to={'/attendance/' + selectedSession.id}>{selectedSession.attendanceSubmittedAt ? 'View attendance' : selectedSession.derivedStatus.attendanceStatus === 'UPCOMING' ? 'View roster' : 'Take Attendance'}</Link>}

            <dl className="grid grid-cols-2 gap-3 text-xs border-y border-slate-100 py-3">
              <div>
                <dt className="text-slate-500">Faculty</dt>
                <dd className="font-medium text-slate-900">
                  {selectedSession.facultyName} ({selectedSession.facultyCode})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Room</dt>
                <dd className="inline-flex items-center gap-1 font-medium text-slate-900">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {selectedSession.room || 'TBA'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Section &amp; Program</dt>
                <dd className="font-medium text-slate-900">
                  {selectedSession.sectionName
                    ? `${selectedSession.programCode} · ${selectedSession.sectionName}`
                    : 'Non-teaching'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Enrolled Students</dt>
                <dd className="font-medium text-slate-900">
                  {selectedSession.entryType === 'TEACHING'
                    ? selectedSession.enrolledStudentCount
                    : 'Not applicable'}
                </dd>
              </div>
            </dl>

            {selectedSession.title && selectedSession.subjectCode && <p>{selectedSession.title}</p>}
            {selectedSession.rescheduledTo && <p>Moved to {selectedSession.rescheduledTo.date} · {selectedSession.rescheduledTo.startTime}–{selectedSession.rescheduledTo.endTime}</p>}
            {selectedSession.cancellationReason && (
              <div className="rounded-md bg-slate-100 p-3 text-xs text-slate-700">
                <strong>Note / Reason:</strong> {selectedSession.cancellationReason}
              </div>
            )}

            {user?.role === 'ADMIN' && selectedSession.recordStatus === 'SCHEDULED' && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <form onSubmit={handleCancelSession} className="space-y-2">
                  <Label htmlFor="cancel-reason">Cancel This Meeting</Label>
                  <div className="flex gap-2">
                    <Input
                      id="cancel-reason"
                      required
                      placeholder="Cancellation reason (e.g. Faculty on duty)"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                    />
                    <Button type="submit" variant="danger" disabled={actionBusy}>
                      Cancel Class
                    </Button>
                  </div>
                </form>

                <form onSubmit={handleRescheduleSession} className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-800">
                    Reschedule This Meeting
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      aria-label="New date"
                      required
                      value={rescheduleForm.newDate}
                      onChange={(e) =>
                        setRescheduleForm({ ...rescheduleForm, newDate: e.target.value })
                      }
                    />
                    <Input
                      aria-label="New room"
                      placeholder="Room"
                      value={rescheduleForm.newRoom}
                      onChange={(e) =>
                        setRescheduleForm({ ...rescheduleForm, newRoom: e.target.value })
                      }
                    />
                    <Input
                      type="time"
                      aria-label="New start time"
                      required
                      value={rescheduleForm.newStartTime}
                      onChange={(e) =>
                        setRescheduleForm({
                          ...rescheduleForm,
                          newStartTime: e.target.value,
                        })
                      }
                    />
                    <Input
                      type="time"
                      aria-label="New end time"
                      required
                      value={rescheduleForm.newEndTime}
                      onChange={(e) =>
                        setRescheduleForm({
                          ...rescheduleForm,
                          newEndTime: e.target.value,
                        })
                      }
                    />
                  </div>
                  <Input
                    required
                    placeholder="Reason for rescheduling"
                    value={rescheduleForm.reason}
                    onChange={(e) =>
                      setRescheduleForm({ ...rescheduleForm, reason: e.target.value })
                    }
                  />
                  <Input
                    placeholder="Conflict override reason (only if overriding overlap)"
                    value={rescheduleForm.overrideReason}
                    onChange={(e) =>
                      setRescheduleForm({
                        ...rescheduleForm,
                        overrideReason: e.target.value,
                      })
                    }
                  />
                  <Button type="submit" variant="secondary" disabled={actionBusy}>
                    Reschedule Session
                  </Button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
