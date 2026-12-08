import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, Layers, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  Skeleton,
} from '../components/ui/Primitives';

interface DashboardSummary {
  currentAcademicYear: { label: string } | null;
  currentSemester: { code: string; name: string } | null;
  stats: {
    assignedOfferingsCount: number;
    assignedSectionsCount: number;
    assignedSubjectsCount: number;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
}

interface FacultyAssignmentItem {
  assignmentId: string;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  semesterName: string;
  programCode: string;
  sectionName: string;
  batchLabel: string;
  defaultRoom: string | null;
  roleType: string;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [assignments, setAssignments] = useState<FacultyAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [sumRes, assignRes] = await Promise.all([
          apiRequest<DashboardSummary>('/faculty/dashboard-summary'),
          apiRequest<{ items: FacultyAssignmentItem[] }>('/faculty/assignments'),
        ]);
        if (!active) return;
        setSummary(sumRes);
        setAssignments(assignRes.items);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const banner = summary?.currentSemester
    ? `${summary.currentAcademicYear?.label ?? ''} · ${summary.currentSemester.name}`
    : undefined;

  return (
    <AppShell academicBanner={banner}>
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Current Semester</p>
                {loading ? (
                  <Skeleton className="mt-2 h-6 w-32" />
                ) : (
                  <p className="mt-1 text-base font-bold text-slate-900">
                    {summary?.currentSemester?.code ?? 'Not configured'}
                  </p>
                )}
              </div>
              <div className="rounded-lg bg-navy-50 p-2.5 text-navy-900">
                <CalendarDays className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Assigned Subjects</p>
                {loading ? (
                  <Skeleton className="mt-2 h-6 w-12" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {summary?.stats.assignedSubjectsCount ?? 0}
                  </p>
                )}
              </div>
              <div className="rounded-lg bg-navy-50 p-2.5 text-navy-900">
                <BookOpen className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Assigned Sections</p>
                {loading ? (
                  <Skeleton className="mt-2 h-6 w-12" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {summary?.stats.assignedSectionsCount ?? 0}
                  </p>
                )}
              </div>
              <div className="rounded-lg bg-navy-50 p-2.5 text-navy-900">
                <Layers className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Active Offerings</p>
                {loading ? (
                  <Skeleton className="mt-2 h-6 w-12" />
                ) : (
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {summary?.stats.assignedOfferingsCount ?? 0}
                  </p>
                )}
              </div>
              <div className="rounded-lg bg-navy-50 p-2.5 text-navy-900">
                <UserCheck className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Assigned Courses & Recent Activity */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Your Assigned Courses &amp; Sections
                </h2>
                <p className="text-xs text-slate-500">
                  Derived directly from administrator teaching assignments
                </p>
              </div>
              <Link
                to="/courses"
                className="text-xs font-medium text-navy-700 hover:underline"
              >
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : assignments.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  No subject offerings are currently assigned to your account.
                  {user?.role === 'ADMIN' && (
                    <div className="mt-2">
                      <Link
                        to="/admin/assignments"
                        className="font-medium text-navy-700 hover:underline"
                      >
                        Assign subjects in Admin Settings →
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {assignments.map((item) => (
                    <div
                      key={item.assignmentId}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900">
                            {item.subjectCode} — {item.subjectName}
                          </span>
                          <Badge variant="navy">{item.subjectType}</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.programCode} · Batch {item.batchLabel} · Section{' '}
                          {item.sectionName} · {item.semesterName}
                          {item.defaultRoom ? ` · Room ${item.defaultRoom}` : ''}
                        </p>
                      </div>
                      <Badge variant="neutral">{item.roleType}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
              <p className="text-xs text-slate-500">Audit trail for your account</p>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading ? (
                <Skeleton className="h-20 w-full" />
              ) : !summary?.recentActivity.length ? (
                <p className="text-sm text-slate-500">No recent activity recorded.</p>
              ) : (
                summary.recentActivity.map((ev) => (
                  <div key={ev.id} className="text-xs border-b border-slate-100 pb-2 last:border-0">
                    <div className="font-medium text-slate-800">{ev.action}</div>
                    <div className="text-slate-500">
                      {new Date(ev.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))
              )}

              {user?.role === 'ADMIN' && (
                <div className="pt-2 border-t border-slate-100">
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800 hover:underline"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Open Administration Portal</span>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
