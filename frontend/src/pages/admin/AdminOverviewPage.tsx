import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Building2, ClipboardList, UserCheck, Users } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { AppShell } from '../../components/layout/AppShell';
import { Card, CardContent, CardHeader, Skeleton } from '../../components/ui/Primitives';

interface AdminOverview {
  counts: {
    departments: number;
    faculty: number;
    subjects: number;
    sections: number;
    activeAssignments: number;
  };
  currentSemester: { code: string; name: string } | null;
}

export function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<AdminOverview>('/admin/overview')
      .then(setData)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load admin overview'),
      )
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    { label: 'Departments', value: data?.counts.departments ?? 0, to: '/admin/structure', icon: Building2 },
    { label: 'Faculty Accounts', value: data?.counts.faculty ?? 0, to: '/admin/faculty', icon: Users },
    { label: 'Subjects', value: data?.counts.subjects ?? 0, to: '/admin/subjects', icon: BookOpen },
    { label: 'Active Assignments', value: data?.counts.activeAssignments ?? 0, to: '/admin/assignments', icon: UserCheck },
  ];

  return (
    <AppShell
      academicBanner={
        data?.currentSemester
          ? `Current Semester: ${data.currentSemester.name}`
          : undefined
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.label} to={item.to} className="block group">
                <Card className="group-hover:border-navy-700/50 transition-colors">
                  <CardContent className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-slate-500">{item.label}</p>
                      {loading ? (
                        <Skeleton className="mt-2 h-7 w-12" />
                      ) : (
                        <p className="mt-1 text-2xl font-bold text-slate-900">{item.value}</p>
                      )}
                    </div>
                    <div className="rounded-lg bg-navy-50 p-2.5 text-navy-900">
                      <Icon className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Administration Workflows
            </h2>
            <p className="text-xs text-slate-500">
              Configure SASTRA departments, programs, semesters, faculty accounts, and
              teaching assignments.
            </p>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link
              to="/admin/faculty"
              className="rounded-md border border-slate-200 p-4 hover:bg-slate-50"
            >
              <div className="font-semibold text-sm text-navy-900">
                1. Manage Faculty Accounts
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Create faculty/admin accounts, toggle active status, grant Excel import
                permission, or reset passwords.
              </p>
            </Link>
            <Link
              to="/admin/structure"
              className="rounded-md border border-slate-200 p-4 hover:bg-slate-50"
            >
              <div className="font-semibold text-sm text-navy-900">
                2. Academic Structure
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Set up departments, degree programs, academic years, semesters, and
                sections.
              </p>
            </Link>
            <Link
              to="/admin/subjects"
              className="rounded-md border border-slate-200 p-4 hover:bg-slate-50"
            >
              <div className="font-semibold text-sm text-navy-900">
                3. Subjects &amp; Offerings
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Define subjects and link them to semester sections as offerings.
              </p>
            </Link>
            <Link
              to="/admin/assignments"
              className="rounded-md border border-slate-200 p-4 hover:bg-slate-50"
            >
              <div className="font-semibold text-sm text-navy-900">
                4. Faculty Assignments
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Assign faculty members to subject offerings and sections.
              </p>
            </Link>
            <Link
              to="/admin/audit-logs"
              className="rounded-md border border-slate-200 p-4 hover:bg-slate-50"
            >
              <div className="flex items-center gap-1.5 font-semibold text-sm text-navy-900">
                <ClipboardList className="h-4 w-4" />
                <span>5. Audit Logs</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Inspect sign-in events, account updates, and academic setup changes.
              </p>
            </Link>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
