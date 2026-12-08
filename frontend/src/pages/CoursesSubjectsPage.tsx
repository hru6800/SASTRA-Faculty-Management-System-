import { useEffect, useState } from 'react';
import { BookOpen, MapPin } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  Skeleton,
} from '../components/ui/Primitives';

interface AssignmentRow {
  assignmentId: string;
  roleType: string;
  facultyName: string;
  facultyCode: string;
  offeringId: string;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  credits: string | null;
  departmentName: string;
  academicYearLabel: string;
  semesterName: string;
  sectionId: string;
  sectionName: string;
  batchLabel: string;
  defaultRoom: string | null;
  programCode: string;
  programName: string;
}

export function CoursesSubjectsPage() {
  const [items, setItems] = useState<AssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ items: AssignmentRow[] }>('/faculty/assignments')
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load courses');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell>
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Assigned Subjects &amp; Sections
          </h2>
          <p className="text-xs text-slate-500">
            Only sections and subject offerings authorized for your faculty profile are
            returned by the backend.
          </p>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</div>
          )}
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No subject offerings assigned yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {items.map((row) => (
                <div
                  key={row.assignmentId}
                  className="rounded-lg border border-slate-200 p-4 hover:border-navy-700/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-navy-900 shrink-0" />
                      <span className="font-semibold text-sm text-slate-900">
                        {row.subjectCode} — {row.subjectName}
                      </span>
                    </div>
                    <Badge variant="navy">{row.subjectType}</Badge>
                  </div>

                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    <div>
                      <span className="font-medium text-slate-700">Program &amp; Section:</span>{' '}
                      {row.programCode} · Batch {row.batchLabel} · Section {row.sectionName}
                    </div>
                    <div>
                      <span className="font-medium text-slate-700">Semester:</span>{' '}
                      {row.academicYearLabel} · {row.semesterName}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <MapPin className="h-3.5 w-3.5" />
                        Room: {row.defaultRoom || 'TBA'}
                      </span>
                      <Badge variant="neutral">
                        {row.credits ? `${row.credits} Credits` : 'Credits N/A'} ·{' '}
                        {row.roleType}
                      </Badge>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
