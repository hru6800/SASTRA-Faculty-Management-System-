import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  MapPin,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  BellPeriod,
  ClassSessionDTO,
  DemoClockConfig,
} from '@sastra/shared';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { DemoClockBar } from '../components/DemoClockBar';
import { SessionStatusBadges } from '../components/SessionStatusBadge';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  Skeleton,
} from '../components/ui/Primitives';

interface TimetableDashboardResponse {
  currentAcademicYear: { label: string } | null;
  currentSemester: { code: string; name: string } | null;
  timezone: string;
  localNowDate: string;
  localNowTime: string;
  demoClock: DemoClockConfig;
  bellPeriods: BellPeriod[];
  stats: {
    classesScheduledToday: number;
    classesCompletedToday: number;
    attendancePendingCount: number;
    totalAssignedStudents: number;
    weeklyTeachingHours: number;
  };
  currentClass: ClassSessionDTO | null;
  nextClass: ClassSessionDTO | null;
  todaySessions: ClassSessionDTO[];
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
}

function formatLiveCountdown(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<TimetableDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tickOffset, setTickOffset] = useState(0);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest<TimetableDashboardResponse>('/timetable/dashboard');
      setData(res);
      setTickOffset(0);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refresh = (event: StorageEvent) => { if (event.key === 'attendance-updated') void loadDashboard(); };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [loadDashboard]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!data || data.demoClock.enabled) return;
    const started = performance.now();
    const countdowns = [data.nextClass, ...data.todaySessions]
      .map(s => s?.derivedStatus.countdownSeconds)
      .filter((seconds): seconds is number => seconds != null);
    const interval = window.setInterval(() => {
      setTickOffset(Math.floor((performance.now() - started) / 1000));
    }, 1000);
    const refresh = window.setTimeout(() => void loadDashboard(), Math.min(60, ...countdowns) * 1000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(refresh);
    };
  }, [data, loadDashboard]);

  const banner = data?.currentSemester
    ? `${data.currentAcademicYear?.label ?? ''} · ${data.currentSemester.name}`
    : undefined;

  const canImport =
    user?.role === 'ADMIN' || Boolean(user?.facultyProfile?.canImportExcel);

  const nextCountdownSecs =
    data?.nextClass?.derivedStatus.countdownSeconds != null
      ? Math.max(0, data.nextClass.derivedStatus.countdownSeconds - tickOffset)
      : null;

  return (
    <AppShell academicBanner={banner}>
      <div className="space-y-6">
        {data && (
          <DemoClockBar
            timezone={data.timezone}
            localNowDate={data.localNowDate}
            localNowTime={data.localNowTime}
            demoClock={data.demoClock}
            onChanged={loadDashboard}
          />
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Scheduled Today</p>
                {loading ? (
                  <Skeleton className="mt-2 h-7 w-12" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data?.stats.classesScheduledToday ?? 0}
                  </p>
                )}
              </div>
              <CalendarDays className="h-5 w-5 text-navy-900" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Completed Today</p>
                {loading ? (
                  <Skeleton className="mt-2 h-7 w-12" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data?.stats.classesCompletedToday ?? 0}
                  </p>
                )}
              </div>
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            </CardContent>
          </Card>

          <Card
            className={
              (data?.stats.attendancePendingCount ?? 0) > 0
                ? 'border-red-300 bg-red-50/60'
                : undefined
            }
          >
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-600">
                  Attendance Pending / Missing
                </p>
                {loading ? (
                  <Skeleton className="mt-2 h-7 w-12" />
                ) : (
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      (data?.stats.attendancePendingCount ?? 0) > 0
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {data?.stats.attendancePendingCount ?? 0}
                  </p>
                )}
              </div>
              <AlertTriangle
                className={`h-5 w-5 ${
                  (data?.stats.attendancePendingCount ?? 0) > 0
                    ? 'text-red-600'
                    : 'text-slate-400'
                }`}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Assigned Students</p>
                {loading ? (
                  <Skeleton className="mt-2 h-7 w-12" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data?.stats.totalAssignedStudents ?? 0}
                  </p>
                )}
              </div>
              <Users className="h-5 w-5 text-navy-900" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Weekly Teaching</p>
                {loading ? (
                  <Skeleton className="mt-2 h-7 w-14" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {data?.stats.weeklyTeachingHours ?? 0}{' '}
                    <span className="text-xs font-medium text-slate-500">hrs</span>
                  </p>
                )}
              </div>
              <Clock className="h-5 w-5 text-navy-900" />
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <p className="text-xs font-medium text-slate-500">Next Class</p>
              {loading ? (
                <Skeleton className="mt-2 h-6 w-28" />
              ) : data?.nextClass ? (
                <div className="mt-1">
                  <div className="text-sm font-bold text-navy-900 truncate">
                    {data.nextClass.subjectCode || data.nextClass.title}
                  </div>
                  <div className="text-xs text-slate-600">
                    {data.nextClass.sessionDate !== data.localNowDate && data.nextClass.sessionDate + ' · '}{data.nextClass.startTime}
                    {nextCountdownSecs !== null
                      ? ` · in ${formatLiveCountdown(nextCountdownSecs)}`
                      : ''}
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-sm font-semibold text-slate-600">
                  No upcoming class
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Today's Timetable & Quick Actions */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Today&apos;s Classes ({data?.localNowDate ?? '...'})
                </h2>
                <p className="text-xs text-slate-500">
                  Class &amp; attendance statuses computed centrally in{' '}
                  {data?.timezone ?? 'Asia/Kolkata'}.
                </p>
              </div>
              <Link
                to="/timetable"
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                Open Full Timetable →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : !data?.todaySessions.length ? (
                <div className="rounded-md border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                  No classes scheduled for {data?.localNowDate}.
                </div>
              ) : (
                data.todaySessions.map((session) => {
                  const st = session.derivedStatus;
                  const liveSecs =
                    st.countdownSeconds !== null
                      ? Math.max(0, st.countdownSeconds - tickOffset)
                      : null;

                  const cardBorder = st.isCurrent
                    ? st.isRedPending
                      ? 'border-2 border-indigo-600 border-l-4 border-l-red-600 bg-indigo-50/40'
                      : 'border-2 border-indigo-600 bg-indigo-50/40'
                    : st.isRedPending
                      ? 'border border-red-300 border-l-4 border-l-red-600 bg-red-50/30'
                      : st.attendanceTone === 'green'
                        ? 'border border-emerald-200 bg-emerald-50/20'
                        : 'border border-slate-200 bg-white';

                  return (
                    <div
                      key={session.id}
                      className={`rounded-lg p-4 transition-colors ${cardBorder}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                              {session.periodLabel ? `${session.periodLabel} · ` : ''}
                              {session.startTime}–{session.endTime}
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {session.subjectCode
                                ? `${session.subjectCode} — ${session.subjectName}`
                                : session.title || 'Scheduled Meeting'}
                            </span>
                            {session.title && session.subjectCode && <Badge variant="navy">{session.title}</Badge>}
                            {session.hasConflict && (
                              <Badge variant="warning">Overlap Detected</Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                            {session.sectionName && (
                              <span>
                                <strong>Section:</strong> {session.programCode} ·{' '}
                                {session.sectionName}
                              </span>
                            )}
                            <span>
                              <strong>Semester:</strong> {session.semesterCode}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" />
                              {session.room || 'Room TBA'}
                            </span>
                            {session.entryType === 'TEACHING' && (
                              <span>
                                <strong>Students:</strong> {session.enrolledStudentCount}
                              </span>
                            )}
                            <span>
                              <strong>Faculty:</strong> {session.facultyName}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          <SessionStatusBadges status={st} />
                          {st.requiresAttendance && <Link className="text-sm font-semibold text-indigo-700 underline" to={'/attendance/' + session.id}>{st.attendanceStatus === 'SUBMITTED' ? 'View attendance' : st.attendanceStatus === 'UPCOMING' ? 'View roster' : 'Take Attendance'}</Link>}
                          {session.rescheduledTo && <span className="text-xs">Moved to {session.rescheduledTo.date} · {session.rescheduledTo.startTime}–{session.rescheduledTo.endTime}</span>}
                          {liveSecs !== null && (
                            <span className="text-[11px] font-mono font-medium text-indigo-800">
                              {st.isCurrent
                                ? `Ends in ${formatLiveCountdown(liveSecs)}`
                                : `Starts in ${formatLiveCountdown(liveSecs)}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-slate-900">Quick Actions</h2>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <Link to="/timetable" className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium bg-navy-900 text-white">
                    <CalendarDays className="h-4 w-4" />
                    <span>View Weekly Timetable</span>
                </Link>
                <Link to="/students" className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-slate-50">
                    <Search className="h-4 w-4" />
                    <span>Search Students</span>
                </Link>
                {canImport && (
                  <Link to="/import" className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-slate-50">
                      <FileSpreadsheet className="h-4 w-4" />
                      <span>Import Student Excel</span>
                  </Link>
                )}
                <Link to="/courses" className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-slate-50">
                    <BookOpen className="h-4 w-4" />
                    <span>Courses &amp; Subjects</span>
                </Link>
                {user?.role === 'ADMIN' && (
                  <Link to="/admin/timetable" className="flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-slate-50">
                      <ShieldCheck className="h-4 w-4" />
                      <span>Admin Timetable Setup</span>
                  </Link>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
              </CardHeader>
              <CardContent className="space-y-3">
                {loading ? <Skeleton className="h-16 w-full"/> : error && !data ? <p>Activity unavailable.</p> : !data?.recentActivity.length ? (
                  <p className="text-sm text-slate-500">No recent activity recorded.</p>
                ) : (
                  data.recentActivity.map((ev) => (
                    <div
                      key={ev.id}
                      className="text-xs border-b border-slate-100 pb-2 last:border-0"
                    >
                      <div className="font-medium capitalize text-slate-800">{ev.action.toLowerCase().replaceAll('_',' ')}</div>
                      <div className="text-slate-500">
                        {new Date(ev.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
