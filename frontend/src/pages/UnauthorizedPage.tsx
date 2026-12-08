import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Button, Card, CardContent } from '../components/ui/Primitives';

export function UnauthorizedPage() {
  return (
    <AppShell>
      <div className="flex justify-center py-12">
        <Card className="max-w-md w-full">
          <CardContent className="p-6 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">Access Restricted</h2>
            <p className="text-sm text-slate-600">
              This page is restricted to SASTRA System Administrators. Your faculty
              account does not have permission to open administration routes.
            </p>
            <div className="pt-2">
              <Link to="/">
                <Button>Return to Faculty Dashboard</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
