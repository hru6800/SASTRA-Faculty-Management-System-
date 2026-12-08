import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { AppShell } from '../../components/layout/AppShell';
import { ConfirmDialog } from '../../components/ConfirmDialog';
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
} from '../../components/ui/Primitives';

interface FacultyRow {
  userId: string;
  email: string;
  role: 'ADMIN' | 'FACULTY';
  isActive: boolean;
  profileId: string | null;
  facultyCode: string | null;
  fullName: string | null;
  designation: string | null;
  departmentId: string | null;
  departmentCode: string | null;
  canImportExcel: boolean;
}

interface DepartmentOption {
  id: string;
  code: string;
  name: string;
}

export function FacultyManagementPage() {
  const { showToast } = useToast();
  const [faculty, setFaculty] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    facultyCode: '',
    email: '',
    password: '',
    role: 'FACULTY' as 'ADMIN' | 'FACULTY',
    designation: 'Assistant Professor',
    departmentId: '',
    canImportExcel: false,
  });

  const [confirmToggle, setConfirmToggle] = useState<FacultyRow | null>(null);
  const [toggling, setToggling] = useState(false);

  const [resetTarget, setResetTarget] = useState<FacultyRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [facRes, deptRes] = await Promise.all([
        apiRequest<{ items: FacultyRow[] }>('/admin/faculty'),
        apiRequest<{ items: DepartmentOption[] }>('/admin/departments'),
      ]);
      setFaculty(facRes.items);
      setDepartments(deptRes.items);
      setForm((prev) => ({
        ...prev,
        departmentId: prev.departmentId || deptRes.items[0]?.id || '',
      }));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load faculty');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/admin/faculty', {
        method: 'POST',
        body: {
          ...form,
          departmentId: form.departmentId || null,
        },
      });
      showToast('success', `Created account for ${form.fullName}`);
      setForm((prev) => ({
        ...prev,
        fullName: '',
        facultyCode: '',
        email: '',
        password: '',
        canImportExcel: false,
      }));
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create account');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async () => {
    if (!confirmToggle) return;
    setToggling(true);
    try {
      await apiRequest(`/admin/faculty/${confirmToggle.userId}`, {
        method: 'PATCH',
        body: { isActive: !confirmToggle.isActive },
      });
      showToast(
        'success',
        `${confirmToggle.fullName || confirmToggle.email} is now ${
          !confirmToggle.isActive ? 'active' : 'inactive'
        }.`,
      );
      setConfirmToggle(null);
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setToggling(false);
    }
  };

  const handleToggleImportPermission = async (row: FacultyRow) => {
    try {
      await apiRequest(`/admin/faculty/${row.userId}`, {
        method: 'PATCH',
        body: { canImportExcel: !row.canImportExcel },
      });
      showToast('success', 'Updated Excel import permission.');
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update permission');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    try {
      await apiRequest(`/admin/faculty/${resetTarget.userId}/reset-password`, {
        method: 'POST',
        body: { newPassword, mustResetPassword: true },
      });
      showToast('success', `Password reset for ${resetTarget.email}`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setResetting(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Create Faculty Account */}
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Create Faculty or Admin Account
            </h2>
            <p className="text-xs text-slate-500">
              Provision authorized accounts only. Public self-registration is disabled.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="fac-name">Full Name</Label>
                <Input
                  id="fac-name"
                  required
                  placeholder="Dr. Priya Subramanian"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="fac-code">Faculty ID</Label>
                <Input
                  id="fac-code"
                  required
                  placeholder="SASTRA-FAC-105"
                  value={form.facultyCode}
                  onChange={(e) => setForm({ ...form, facultyCode: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="fac-email">Institutional Email</Label>
                <Input
                  id="fac-email"
                  type="email"
                  required
                  placeholder="priya.cse@sastra.example.edu"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="fac-password">Initial Password (min 8 chars)</Label>
                <Input
                  id="fac-password"
                  type="password"
                  minLength={8}
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="fac-dept">Department</Label>
                <Select
                  id="fac-dept"
                  value={form.departmentId}
                  onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                >
                  <option value="">None</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="fac-desig">Designation</Label>
                <Input
                  id="fac-desig"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="fac-role">Role</Label>
                <Select
                  id="fac-role"
                  value={form.role}
                  onChange={(e) =>
                    setForm({ ...form, role: e.target.value as 'ADMIN' | 'FACULTY' })
                  }
                >
                  <option value="FACULTY">FACULTY</option>
                  <option value="ADMIN">ADMIN</option>
                </Select>
              </div>
              <div className="flex items-end justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2">
                  <input
                    type="checkbox"
                    checked={form.canImportExcel}
                    onChange={(e) =>
                      setForm({ ...form, canImportExcel: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Excel Import
                </label>
                <Button type="submit" disabled={creating}>
                  <Plus className="h-4 w-4" />
                  <span>{creating ? 'Creating...' : 'Create'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Accounts Table */}
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Registered Faculty &amp; Administrators ({faculty.length})
            </h2>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {loading ? (
              <div className="p-5 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Faculty</th>
                    <th className="px-4 py-3">ID / Dept</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Excel Import</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {faculty.map((row) => (
                    <tr key={row.userId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {row.fullName || 'Unnamed'}
                        </div>
                        <div className="text-xs text-slate-500">{row.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-slate-800">
                          {row.facultyCode || '—'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {row.departmentCode || 'No Dept'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.role === 'ADMIN' ? 'navy' : 'neutral'}>
                          {row.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => void handleToggleImportPermission(row)}
                          className="text-xs font-medium text-navy-700 hover:underline"
                        >
                          {row.canImportExcel ? 'Enabled (Revoke)' : 'Disabled (Grant)'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.isActive ? 'success' : 'danger'}>
                          {row.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setResetTarget(row);
                            setNewPassword('');
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Reset</span>
                        </Button>
                        <Button
                          size="sm"
                          variant={row.isActive ? 'outline' : 'secondary'}
                          onClick={() => setConfirmToggle(row)}
                        >
                          {row.isActive ? (
                            <>
                              <UserX className="h-3.5 w-3.5 text-red-600" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                              <span>Activate</span>
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={
          confirmToggle?.isActive ? 'Deactivate Account?' : 'Activate Account?'
        }
        description={
          confirmToggle?.isActive
            ? `Deactivating ${confirmToggle.fullName || confirmToggle.email} will immediately revoke active sessions and block sign-in.`
            : `Reactivate ${confirmToggle?.fullName || confirmToggle?.email} so they can sign in again.`
        }
        confirmLabel={confirmToggle?.isActive ? 'Deactivate' : 'Activate'}
        confirmVariant={confirmToggle?.isActive ? 'danger' : 'primary'}
        busy={toggling}
        onConfirm={() => void handleToggleActive()}
        onCancel={() => setConfirmToggle(null)}
      />

      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Reset Password for {resetTarget.fullName || resetTarget.email}
            </h2>
            <div>
              <Label htmlFor="reset-new-pw">New Password (min 8 characters)</Label>
              <Input
                id="reset-new-pw"
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setResetTarget(null)}
                disabled={resetting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={resetting}>
                {resetting ? 'Saving...' : 'Update Password'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
