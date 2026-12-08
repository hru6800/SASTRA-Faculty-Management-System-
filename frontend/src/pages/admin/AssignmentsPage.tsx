import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { AppShell } from '../../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Label,
  Select,
} from '../../components/ui/Primitives';

interface FacultyOption {
  profileId: string | null;
  facultyCode: string | null;
  fullName: string | null;
  role: string;
  isActive: boolean;
}
interface OfferingOption {
  id: string;
  subjectCode: string;
  subjectName: string;
  programCode: string;
  sectionName: string;
  semesterCode: string;
}
interface AssignmentRow {
  id: string;
  facultyCode: string;
  facultyName: string;
  subjectCode: string;
  subjectName: string;
  programCode: string;
  sectionName: string;
  semesterCode: string;
  roleType: string;
  isActive: boolean;
}

export function AssignmentsPage() {
  const { showToast } = useToast();
  const [faculty, setFaculty] = useState<FacultyOption[]>([]);
  const [offerings, setOfferings] = useState<OfferingOption[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [form, setForm] = useState({
    facultyId: '',
    subjectOfferingId: '',
    roleType: 'PRIMARY',
  });

  const loadAll = useCallback(async () => {
    try {
      const [f, o, a] = await Promise.all([
        apiRequest<{ items: FacultyOption[] }>('/admin/faculty'),
        apiRequest<{ items: OfferingOption[] }>('/admin/offerings'),
        apiRequest<{ items: AssignmentRow[] }>('/admin/assignments'),
      ]);
      const validFaculty = f.items.filter((x) => x.profileId && x.isActive);
      setFaculty(validFaculty);
      setOfferings(o.items);
      setAssignments(a.items);
      setForm((prev) => ({
        ...prev,
        facultyId: prev.facultyId || validFaculty[0]?.profileId || '',
        subjectOfferingId: prev.subjectOfferingId || o.items[0]?.id || '',
      }));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load assignments');
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/assignments', { method: 'POST', body: form });
      showToast('success', 'Faculty assigned to subject offering');
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Assignment failed');
    }
  };

  const handleToggle = async (row: AssignmentRow) => {
    try {
      await apiRequest(`/admin/assignments/${row.id}`, {
        method: 'PATCH',
        body: { isActive: !row.isActive },
      });
      showToast('success', 'Assignment updated');
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update assignment');
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Assign Faculty to Subject Offering &amp; Section
            </h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAssign} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
              <div>
                <Label htmlFor="assign-fac">Faculty Member</Label>
                <Select
                  id="assign-fac"
                  value={form.facultyId}
                  onChange={(e) => setForm({ ...form, facultyId: e.target.value })}
                >
                  {faculty.map((f) => (
                    <option key={f.profileId!} value={f.profileId!}>
                      {f.facultyCode} — {f.fullName}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="assign-off">Subject Offering (Section &amp; Semester)</Label>
                <Select
                  id="assign-off"
                  value={form.subjectOfferingId}
                  onChange={(e) =>
                    setForm({ ...form, subjectOfferingId: e.target.value })
                  }
                >
                  {offerings.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.subjectCode} ({o.subjectName}) · {o.programCode} Sec{' '}
                      {o.sectionName} · {o.semesterCode}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Label htmlFor="assign-role">Role</Label>
                  <Select
                    id="assign-role"
                    value={form.roleType}
                    onChange={(e) => setForm({ ...form, roleType: e.target.value })}
                  >
                    <option value="PRIMARY">PRIMARY</option>
                    <option value="CO_FACULTY">CO_FACULTY</option>
                    <option value="LAB_INSTRUCTOR">LAB_INSTRUCTOR</option>
                  </Select>
                </div>
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Assign
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Current Teaching Assignments ({assignments.length})
            </h2>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Faculty</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Section / Semester</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.facultyName}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {row.facultyCode}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold">{row.subjectCode}</span> —{' '}
                      {row.subjectName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {row.programCode} · Sec {row.sectionName} · {row.semesterCode}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="navy">{row.roleType}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={row.isActive ? 'success' : 'neutral'}>
                        {row.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleToggle(row)}
                      >
                        {row.isActive ? 'Disable' : 'Enable'}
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
