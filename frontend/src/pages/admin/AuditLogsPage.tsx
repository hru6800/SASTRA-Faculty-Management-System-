import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Card, CardContent, CardHeader, Skeleton } from '../../components/ui/Primitives';

interface AuditRow {
  id: string;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export function AuditLogsPage() {
  const [items, setItems] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ items: AuditRow[] }>('/admin/audit-logs')
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load logs'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Security &amp; Academic Audit Trail
          </h2>
          <p className="text-xs text-slate-500">
            Latest 100 recorded authentication and administrative events
          </p>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {error && <div className="p-4 text-sm text-red-700">{error}</div>}
          {loading ? (
            <div className="p-5 space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-800">
                      {log.actorEmail || 'Anonymous'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={log.action.includes('FAILED') || log.action.includes('REJECTED') ? 'danger' : 'navy'}>
                        {log.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {log.entityType}
                      {log.entityId ? ` (${log.entityId.slice(0, 8)}...)` : ''}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                      {log.ipAddress || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
