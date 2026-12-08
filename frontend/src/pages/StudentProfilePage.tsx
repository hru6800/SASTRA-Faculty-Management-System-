import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  Label,
  Select,
  Skeleton,
} from '../components/ui/Primitives';

interface StudentProfileResponse {
  student: {
    id: string;
    applicationNumber: string;
    registerNumber: string | null;
    fullName: string;
    batchLabel: string;
    collegeEmail: string | null;
    phone: string | null;
    status: string;
    departmentCode: string;
    departmentName: string;
    programCode: string;
    programName: string;
  };
  enrollments: Array<{
    enrollmentId: string;
    academicYearLabel: string;
    semesterId: string;
    semesterCode: string;
    semesterName: string;
    semesterNumber: number;
    isCurrentSemester: boolean;
    sectionName: string;
    batchLabel: string;
    enrollmentStatus: string;
    programCode: string;
    subjects: Array<{
      id: string;
      subjectCode: string;
      subjectName: string;
      credits: string | null;
      subjectType: string;
      marks: string | null;
      maxMarks: string | null;
      grade: string | null;
      resultStatus: string | null;
      attendancePercentage: number | null;
    }>;
  }>;
}

function displayOrNoData(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === '') return 'No data';
  return String(val);
}

export function StudentProfilePage() {
  const { studentId } = useParams<{ studentId: string }>();
  const [data, setData] = useState<StudentProfileResponse | null>(null);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    apiRequest<StudentProfileResponse>(`/students/${studentId}`)
      .then((res) => {
        setData(res);
        setSelectedSemesterId(res.enrollments[0]?.semesterId ?? 'ALL');
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load student profile'),
      )
      .finally(() => setLoading(false));
  }, [studentId]);

  const visibleEnrollments =
    data?.enrollments.filter(
      (e) => selectedSemesterId === 'ALL' || e.semesterId === selectedSemesterId,
    ) ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <Link
            to="/students"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Student Search</span>
          </Link>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading ? (
          <Card>
            <CardContent className="space-y-3 p-6">
              <Skeleton className="h-7 w-64" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        ) : (
          data && (
            <>
              {/* Persistent Profile Header */}
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {data.student.fullName}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {data.student.programName} · Batch {data.student.batchLabel}
                    </p>
                  </div>
                  <Badge variant={data.student.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {data.student.status}
                  </Badge>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-sm">
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Application No. (Unique ID)
                      </dt>
                      <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                        {data.student.applicationNumber}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Register No.</dt>
                      <dd className="mt-0.5 font-mono text-slate-900">
                        {data.student.registerNumber ?? (
                          <span className="italic text-slate-400">No data</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Department</dt>
                      <dd className="mt-0.5 text-slate-900">
                        {data.student.departmentCode} — {data.student.departmentName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">College Email</dt>
                      <dd className="mt-0.5 text-slate-900">
                        {displayOrNoData(data.student.collegeEmail)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Phone</dt>
                      <dd className="mt-0.5 text-slate-900">
                        {displayOrNoData(data.student.phone)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Total Semesters Recorded
                      </dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {data.enrollments.length}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              {/* Semester History Selector */}
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Semester Enrollment &amp; Academic History
                    </h3>
                    <p className="text-xs text-slate-500">
                      Historical semester records are preserved independently; missing
                      values explicitly display &ldquo;No data&rdquo;.
                    </p>
                  </div>
                  <div className="w-64">
                    <Label htmlFor="sem-history-select">Semester Selector</Label>
                    <Select
                      id="sem-history-select"
                      value={selectedSemesterId}
                      onChange={(e) => setSelectedSemesterId(e.target.value)}
                    >
                      <option value="ALL">All Semesters ({data.enrollments.length})</option>
                      {data.enrollments.map((e) => (
                        <option key={e.enrollmentId} value={e.semesterId}>
                          {e.semesterCode} — Sec {e.sectionName}
                        </option>
                      ))}
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  {visibleEnrollments.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No semester enrollment records found.
                    </p>
                  ) : (
                    visibleEnrollments.map((enr) => (
                      <div
                        key={enr.enrollmentId}
                        className="rounded-lg border border-slate-200 overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 border-b border-slate-200">
                          <div>
                            <span className="font-semibold text-sm text-slate-900">
                              {enr.academicYearLabel} · {enr.semesterName} (Sem{' '}
                              {enr.semesterNumber})
                            </span>
                            <span className="ml-2 text-xs text-slate-600">
                              {enr.programCode} · Section {enr.sectionName} · Batch{' '}
                              {enr.batchLabel}
                            </span>
                          </div>
                          <div className="flex gap-2">
                            {enr.isCurrentSemester && <Badge variant="navy">Current</Badge>}
                            <Badge variant="neutral">{enr.enrollmentStatus}</Badge>
                          </div>
                        </div>

                        {enr.subjects.length === 0 ? (
                          <div className="p-4 text-xs text-slate-500">
                            Enrolled in section; no subject-level marks or attendance data
                            recorded yet (No data).
                          </div>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-100 bg-white text-slate-500">
                              <tr>
                                <th className="px-4 py-2">Subject</th>
                                <th className="px-4 py-2">Credits</th>
                                <th className="px-4 py-2">Marks</th>
                                <th className="px-4 py-2">Grade</th>
                                <th className="px-4 py-2">Result</th>
                                <th className="px-4 py-2">Attendance</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {enr.subjects.map((sub) => (
                                <tr key={sub.id}>
                                  <td className="px-4 py-2.5 font-medium text-slate-900">
                                    <span className="font-mono">{sub.subjectCode}</span> —{' '}
                                    {sub.subjectName}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    {displayOrNoData(sub.credits)}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    {sub.marks !== null
                                      ? `${sub.marks}${sub.maxMarks ? ` / ${sub.maxMarks}` : ''}`
                                      : 'No data'}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    {displayOrNoData(sub.grade)}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    {displayOrNoData(sub.resultStatus)}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    {sub.attendancePercentage !== null
                                      ? `${sub.attendancePercentage}%`
                                      : 'No data'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </>
          )
        )}
      </div>
    </AppShell>
  );
}
