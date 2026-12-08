import { useAuth } from '../context/AuthContext';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Card, CardContent, CardHeader } from '../components/ui/Primitives';

export function FacultyProfilePage() {
  const { user } = useAuth();
  const profile = user?.facultyProfile;

  return (
    <AppShell>
      <Card className="max-w-2xl">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {profile?.fullName || user?.email}
              </h2>
              <p className="text-xs text-slate-500">
                {profile?.designation || 'Faculty / Administration Member'}
              </p>
            </div>
            <Badge variant={user?.role === 'ADMIN' ? 'navy' : 'neutral'}>
              {user?.role}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs font-medium text-slate-500">Faculty / Staff ID</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {profile?.facultyCode || 'Not assigned'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Institutional Email</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{user?.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Department</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {profile?.departmentName
                  ? `${profile.departmentCode} — ${profile.departmentName}`
                  : 'Not assigned'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Excel Import Permission</dt>
              <dd className="mt-0.5">
                <Badge variant={profile?.canImportExcel ? 'success' : 'neutral'}>
                  {profile?.canImportExcel ? 'Authorized' : 'Admin Only'}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Account Status</dt>
              <dd className="mt-0.5">
                <Badge variant={user?.isActive ? 'success' : 'danger'}>
                  {user?.isActive ? 'Active' : 'Inactive'}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Last Sign-In</dt>
              <dd className="mt-0.5 text-slate-700">
                {user?.lastLoginAt
                  ? new Date(user.lastLoginAt).toLocaleString()
                  : 'Current session'}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </AppShell>
  );
}
