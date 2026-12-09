import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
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
  departments: Array<{ id: string; code: string; name: string }>;
  programs: Array<{ id: string; departmentId: string; code: string; name: string }>;
  semesters: Array<{ id: string; code: string; name: string }>;
  sections: Array<{ id: string; programId: string; semesterId: string; name: string; batchLabel: string }>;
  batches: string[];
}

interface StudentListItem {
  id: string;
  applicationNumber: string;
  registerNumber: string | null;
  fullName: string;
  batchLabel: string;
  departmentCode: string;
  programCode: string;
  latestSemesterCode: string | null;
  latestSectionName: string | null;
  status: string;
}

export function StudentSearchPage() {
  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [filters, setFilters] = useState({
    q: '',
    departmentId: '',
    programId: '',
    semesterId: '',
    sectionId: '',
    batchLabel: '',
  });
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<StudentListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<FilterOptions>('/students/filter-options')
      .then(setOptions)
      .catch(() => {});
  }, []);

  const searchStudents = useCallback(async (targetPage: number, currentFilters: typeof filters) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(targetPage));
      params.set('pageSize', '20');
      if (currentFilters.q.trim()) params.set('q', currentFilters.q.trim());
      if (currentFilters.departmentId) params.set('departmentId', currentFilters.departmentId);
      if (currentFilters.programId) params.set('programId', currentFilters.programId);
      if (currentFilters.semesterId) params.set('semesterId', currentFilters.semesterId);
      if (currentFilters.sectionId) params.set('sectionId', currentFilters.sectionId);
      if (currentFilters.batchLabel) params.set('batchLabel', currentFilters.batchLabel);

      const res = await apiRequest<{
        items: StudentListItem[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/students?${params.toString()}`);

      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setPage(res.page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search students');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void searchStudents(1, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Search Students (Authorized Scope)
            </h2>
            <p className="text-xs text-slate-500">
              Search by Application No., Register No., or Student Name with server-side
              pagination and filters.
            </p>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void searchStudents(1, filters);
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 items-end"
            >
              <div className="sm:col-span-2">
                <Label htmlFor="stu-q">Search Query</Label>
                <Input
                  id="stu-q"
                  placeholder="Application No., Register No., or Name"
                  value={filters.q}
                  onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                />
              </div>

              <div>
                <Label htmlFor="stu-dept">Department</Label>
                <Select
                  id="stu-dept"
                  value={filters.departmentId}
                  onChange={(e) =>
                    setFilters({ ...filters, departmentId: e.target.value, programId: '' })
                  }
                >
                  <option value="">All Departments</option>
                  {options?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="stu-prog">Program</Label>
                <Select
                  id="stu-prog"
                  value={filters.programId}
                  onChange={(e) => setFilters({ ...filters, programId: e.target.value })}
                >
                  <option value="">All Programs</option>
                  {options?.programs
                    .filter(
                      (p) => !filters.departmentId || p.departmentId === filters.departmentId,
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code}
                      </option>
                    ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="stu-batch">Batch</Label>
                <Select
                  id="stu-batch"
                  value={filters.batchLabel}
                  onChange={(e) => setFilters({ ...filters, batchLabel: e.target.value })}
                >
                  <option value="">All Batches</option>
                  {options?.batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="stu-sem">Semester</Label>
                <Select
                  id="stu-sem"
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
                <Label htmlFor="stu-sec">Section</Label>
                <Select
                  id="stu-sec"
                  value={filters.sectionId}
                  onChange={(e) => setFilters({ ...filters, sectionId: e.target.value })}
                >
                  <option value="">All Sections</option>
                  {options?.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Sec {s.name} ({s.batchLabel})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  <Search className="h-4 w-4" />
                  <span>Search</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const cleared = {
                      q: '',
                      departmentId: '',
                      programId: '',
                      semesterId: '',
                      sectionId: '',
                      batchLabel: '',
                    };
                    setFilters(cleared);
                    void searchStudents(1, cleared);
                  }}
                >
                  Reset
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Results ({total})
            </h2>
            {totalPages > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1 || loading}
                  onClick={() => void searchStudents(page - 1, filters)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span>
                  Page {page} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages || loading}
                  onClick={() => void searchStudents(page + 1, filters)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {error && <div className="p-4 text-sm text-red-700">{error}</div>}
            {loading ? (
              <div className="p-5 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No matching student records found in your authorized scope.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Application No.</th>
                    <th className="px-4 py-3">Register No.</th>
                    <th className="px-4 py-3">Student Name</th>
                    <th className="px-4 py-3">Program / Batch</th>
                    <th className="px-4 py-3">Current / Latest Section</th>
                    <th className="px-4 py-3 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                        {st.applicationNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {st.registerNumber ?? (
                          <span className="italic text-slate-400">No data</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {st.fullName}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {st.programCode} · {st.batchLabel}
                      </td>
                      <td className="px-4 py-3">
                        {st.latestSemesterCode ? (
                          <Badge variant="navy">
                            Sec {st.latestSectionName} · {st.latestSemesterCode}
                          </Badge>
                        ) : (
                          <span className="text-xs italic text-slate-400">No data</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/students/${st.id}`}
                          className="text-xs font-semibold text-navy-700 hover:underline"
                        >
                          View Profile →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
