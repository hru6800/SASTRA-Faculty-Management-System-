import { useEffect, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router-dom';
import type { ClassSessionDTO } from '@sastra/shared';
import { AppShell } from '../components/layout/AppShell';
import { SessionStatusBadges } from '../components/SessionStatusBadge';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button, Card, CardContent, Input, Label, Select } from '../components/ui/Primitives';
import { apiRequest } from '../lib/api';

type Row = { studentId: string; applicationNumber: string; name: string; status: string };
type Sheet = { session: ClassSessionDTO; rows: Row[]; statuses: string[]; admin: boolean; revision: number; saved: { at: string; by: string; reason: string | null } | null };
const label = (value: string) => value[0] + value.slice(1).toLowerCase();
export function AttendancePage() {
  const {id} = useParams();
  return <MeetingSheet key={id} id={id!} />;
}

function MeetingSheet({id}: {id: string}) {
  const url = '/attendance/' + id;
  const [sheet,setSheet] = useState<Sheet | null>(null);
  const [draft,setDraft] = useState<Record<string,string>>({});
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(0);
  const [reason,setReason] = useState('');
  const [exception,setException] = useState(false);
  const [editing,setEditing] = useState('');
  const [bulk,setBulk] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const dirty = !!sheet?.rows.some(r => draft[r.studentId] && draft[r.studentId] !== r.status) || !!reason || exception;
  const blocker = useBlocker(dirty || busy);
  useEffect(() => {
    let active = true;
    apiRequest<Sheet>(url).then(data => {if (active) setSheet(data);}).catch(err => {if(active) setError(err.message);});
    return () => {active = false;};
  },[url]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {e.preventDefault(); e.returnValue = '';};
    window.addEventListener('beforeunload',warn);
    return () => window.removeEventListener('beforeunload',warn);
  },[dirty,busy]);
  const rows = sheet?.rows ?? [];
  const status = (r: Row) => draft[r.studentId] ?? r.status;
  const filtered = rows.filter(r => (r.applicationNumber+' '+r.name).toLowerCase().includes(query.trim().toLowerCase()));
  const count = (value: string) => rows.filter(r => status(r) === value).length;
  const open = sheet && !sheet.saved && sheet.session.derivedStatus.attendanceStatus !== 'UPCOMING';
  const clear = () => {setDraft({}); setReason(''); setException(false); setEditing('');};
  async function saveDraft() {
    if (!open || busy) return;
    setBusy(true); setError('');
    try {
      const records = rows.map(r => ({studentId:r.studentId,status:status(r)}));
      const {revision} = await apiRequest<{revision:number}>(url+'/draft',{method:'PUT',body:{revision:sheet.revision,records}});
      setSheet({...sheet,revision,rows:rows.map(r => ({...r,status:status(r)}))});
      setDraft({});
    } catch(err) {setError(err instanceof Error ? err.message : 'Could not save draft.');}
    finally {setBusy(false);}
  }
  async function save() {
    if (!sheet || busy) return;
    setBusy(true); setError('');
    try {
      const row = rows.find(r=>r.studentId === editing);
      await apiRequest(url,{method: row ? 'PATCH' : 'POST', body: row
        ? {studentId:editing,previous:row.status,status:status(row),reason}
        : {key,revision:sheet.revision,records:rows.map(r=>({studentId:r.studentId,status:status(r)})),exceptionReason:exception ? reason : undefined}});
      setSheet(await apiRequest<Sheet>(url)); clear();
      localStorage.setItem('attendance-updated',crypto.randomUUID());
    } catch(err) {setError(err instanceof Error ? err.message : 'Save failed. Retry or reload the saved sheet.');}
    finally {setBusy(false);}
  }
  return <AppShell beforeSignOut={() => !busy && (!dirty || window.confirm('Discard unsaved attendance changes?'))}>
    <div className="mx-auto max-w-5xl space-y-4">
      <Link className="text-sm text-indigo-700 underline" to="/timetable">Back to timetable</Link>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!sheet && !error && <p>Loading attendance…</p>}
      {sheet && <>
        <Card><CardContent className="space-y-2">
          <h2 className="text-xl font-bold">{sheet.session.subjectCode} · {sheet.session.subjectName}</h2>
          <p>{sheet.session.sessionDate} · {sheet.session.startTime}–{sheet.session.endTime} · {sheet.session.room || 'Room unassigned'}</p>
          <p>{sheet.session.programName} · {sheet.session.sectionName} · {sheet.session.semesterName} · {sheet.session.facultyName}</p>
          <SessionStatusBadges status={sheet.session.derivedStatus}/>
          {!sheet.saved && sheet.revision > 0 && <p role="status">Draft saved · revision {sheet.revision}</p>}
          {sheet.saved && <p role="status">Saved {new Date(sheet.saved.at).toLocaleString('en-IN',{timeZone:sheet.session.derivedStatus.timezone})} ({sheet.session.derivedStatus.timezone}) by {sheet.saved.by}. {sheet.saved.reason && 'Exception: '+sheet.saved.reason}</p>}
        </CardContent></Card>
        <Card><CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4 text-sm font-semibold">{[...new Set(['PRESENT','ABSENT','UNMARKED',...sheet.statuses,...rows.map(r=>r.status)])].map(v=><span key={v}>{label(v)} {count(v)}</span>)}<span>Total {rows.length}</span></div>
          {rows.length === 0 ? <p>No students are enrolled for this meeting.</p> : <>
            <div className="flex flex-wrap items-end gap-3"><div><Label htmlFor="roster-search">Find a student</Label><Input id="roster-search" placeholder="Name or Application No." value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></div>
              {open && <Button variant="outline" disabled={busy} onClick={()=>setBulk(true)}>Mark all Present</Button>}</div>
            <table className="w-full text-left text-sm"><thead><tr><th>Application No.</th><th>Student</th><th>Attendance</th></tr></thead><tbody>
              {filtered.slice(page*25,page*25+25).map(r=><tr className="border-t border-slate-200" key={r.studentId}><td className="py-2">{r.applicationNumber}</td><td>{r.name}</td><td>
                {open || editing === r.studentId ? <Select aria-label={'Attendance for '+r.name} disabled={busy} value={status(r)} onChange={e=>setDraft({...draft,[r.studentId]:e.target.value})}>
                  {[...new Set(['UNMARKED',...sheet.statuses,r.status])].map(v=><option key={v} value={v}>{label(v)}</option>)}</Select> : <>{label(r.status)} {sheet.saved && sheet.admin && !editing && <Button variant="ghost" size="sm" onClick={()=>setEditing(r.studentId)}>Correct</Button>}</>}
              </td></tr>)}</tbody></table>
            {!filtered.length && <p>No matching students.</p>}
            {filtered.length > 25 && <div className="flex items-center gap-3"><Button variant="outline" disabled={!page} onClick={()=>setPage(page-1)}>Previous</Button>Page {page+1} of {Math.ceil(filtered.length/25)}<Button variant="outline" disabled={(page+1)*25>=filtered.length} onClick={()=>setPage(page+1)}>Next</Button></div>}
            {open && sheet.admin && count('UNMARKED')>0 && <label><input type="checkbox" checked={exception} onChange={e=>setException(e.target.checked)}/> Authorize an unmarked exception</label>}
            {(exception || editing) && <div><Label htmlFor="reason">Reason {editing && 'for correcting '+rows.find(r=>r.studentId===editing)?.name}</Label><Input id="reason" value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></div>}
            {(open || editing) && <Button disabled={busy || (editing ? !reason.trim() || !sheet.statuses.includes(draft[editing] ?? '') || draft[editing]===rows.find(r=>r.studentId===editing)?.status : count('UNMARKED')>0 && !(exception && reason.trim()))} onClick={()=>void save()}>{busy?'Saving…':editing?'Save correction':'Submit attendance'}</Button>}
            {open && <Button variant="outline" disabled={busy || !rows.some(r=>status(r)!==r.status)} onClick={()=>void saveDraft()}>Save draft</Button>}
            {editing && <Button variant="outline" disabled={busy} onClick={clear}>Cancel correction</Button>}
          </>}
        </CardContent></Card>
      </>}
    </div>
    <ConfirmDialog open={bulk} title="Mark every student Present?" description={'This replaces marks for all '+rows.length+' students, including those on other pages.'} confirmLabel="Mark all Present" confirmVariant="primary" onCancel={()=>setBulk(false)} onConfirm={()=>{setDraft(Object.fromEntries(rows.map(r=>[r.studentId,'PRESENT'])));setBulk(false);}}/>
    <ConfirmDialog open={blocker.state==='blocked'} title="Leave attendance?" description="Your unsaved changes will be lost." confirmLabel="Discard and leave" busy={busy} onCancel={()=>blocker.reset?.()} onConfirm={()=>blocker.proceed?.()}/>
  </AppShell>;
}
