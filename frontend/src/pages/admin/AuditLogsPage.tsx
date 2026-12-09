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
  const [filters,setFilters] = useState('');
  const [page,setPage] = useState(1);
  const [hasMore,setHasMore] = useState(false);
  const [refresh,setRefresh] = useState(0);

  useEffect(() => {
    let active=true;
    setLoading(true); setError(null);
    apiRequest<{ items: AuditRow[]; hasMore:boolean }>('/admin/audit-logs?page='+page+'&'+filters)
      .then((res) => {if(active){setItems(res.items);setHasMore(res.hasMore);}})
      .catch((err) => {if(active) setError(err instanceof Error ? err.message : 'Failed to load logs');})
      .finally(() => {if(active) setLoading(false);});
    return ()=>{active=false;};
  }, [filters,page,refresh]);

  return (
    <AppShell>
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Security &amp; Academic Audit Trail
          </h2>
          <p className="text-xs text-slate-500">
            Recorded academic and security events, newest first. Dates use your local time.
          </p>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <form className="grid gap-3 p-4 sm:grid-cols-3" onSubmit={e=>{
            e.preventDefault();
            const values=new FormData(e.currentTarget), query=new URLSearchParams();
            for(const key of ['actor','action','entity','from','until']){
              const value=String(values.get(key) ?? '').trim();
              if(!value) continue;
              if(key==='from' || key==='until'){
                const date=new Date(value+'T00:00:00');
                if(key==='until') date.setDate(date.getDate()+1);
                query.set(key,date.toISOString());
              } else query.set(key,value);
            }
            setPage(1);setFilters(query.toString());setRefresh(v=>v+1);
          }}>
            {Object.entries({actor:'Actor email',action:'Action',entity:'Entity type',from:'From',until:'Through'}).map(([key,label])=>
              <label key={key} className="grid gap-1 text-sm">{label}<input className="min-w-0 rounded border p-2" name={key}
                maxLength={160} type={key==='from'||key==='until'?'date':'search'}/></label>)}
            <button className="self-end rounded bg-navy-900 p-2 text-white">Apply filters</button>
          </form>
          {error && <div role="alert" className="p-4 text-sm text-red-700">{error} <button onClick={()=>setRefresh(v=>v+1)}>Retry</button></div>}
          {loading ? (
            <div role="status" aria-label="Loading audit events" className="p-5 space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : error ? null : !items.length ? <p className="p-4">No matching audit events.</p> : (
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
          {!loading && !error && <nav aria-label="Audit pages" className="flex justify-between p-4 text-sm">
            <button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span>
            <button disabled={!hasMore} onClick={()=>setPage(page+1)}>Next</button>
          </nav>}
        </CardContent>
      </Card>
    </AppShell>
  );
}
