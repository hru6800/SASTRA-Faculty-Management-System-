import { useEffect, useState } from 'react';
import { apiRequest, downloadFileFromApi } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AppShell } from '../components/layout/AppShell';
import { Skeleton } from '../components/ui/Primitives';

type Term = { year:string; label:string; semester:string; name:string };
type Offering = { semester_id:string; section_id:string; section:string; subject_id:string; subject:string };
type Options = { terms:Term[]; offerings:Offering[]; titles:Record<string,string> };
type Preview = { title:string; note:string; rows:Record<string,string|number|null>[]; weights?:{late:boolean;excused:boolean} };
export function ReportsPage() {
  const {user} = useAuth();
  const {showToast} = useToast();
  const [saving,setSaving] = useState(false), [revision,setRevision] = useState(0);
  const [options,setOptions] = useState<Options>();
  const [term,setTerm] = useState<Term>();
  const [kind,setKind] = useState('sheet');
  const [section,setSection] = useState(''), [subject,setSubject] = useState('');
  const [from,setFrom] = useState(''), [to,setTo] = useState('');
  const [preview,setPreview] = useState<{path:string;data:Preview}>();
  const [error,setError] = useState('');
  useEffect(()=>{
    let active = true;
    apiRequest<Options>('/reports/options').then(o=>{if (active) {setOptions(o); setTerm(o.terms[0]);}})
      .catch(e=>{if(active) setError(e.message);});
    return ()=>{active=false;};
  },[]);
  const params = new URLSearchParams();
  if (term) { params.set('year',term.year); params.set('semester',term.semester); }
  for (const [key,value] of Object.entries({section,subject,from,to})) if(value) params.set(key,value);
  const path = '/reports/'+kind+'?'+params;
  useEffect(()=>{
    if (!term) return;
    let active=true;
    setError('');
    apiRequest<Preview>(path).then(data=>{if(active) setPreview({path,data});}).catch(e=>{if(active) setError(e.message);});
    return ()=>{active=false;};
  },[path,term,revision]);
  function selectTerm(next?:Term) {setTerm(next);setSection('');setSubject('');}
  const offers = options?.offerings.filter(o=>o.semester_id===term?.semester) ?? [];
  const data = preview?.path === path ? preview.data : undefined;
  async function changeWeight(mark:'late'|'excused',value:boolean) {
    if (!window.confirm('Apply this percentage rule to all institution reports, including historical reports?')) return;
    setSaving(true);
    try {
      await apiRequest('/admin/settings/'+mark+'_counts_as_present',{method:'PUT',body:{value}});
      setPreview(undefined); setRevision(r=>r+1);
      showToast('success','Institution attendance settings saved.');
    } catch(e) {setError(e instanceof Error ? e.message : 'Settings update failed');}
    finally {setSaving(false);}
  }
  function select(label:string,value:string,items:[string,string][],change:(s:string)=>void) {
    return <label className="grid gap-1 text-sm">{label}<select className="rounded border p-2" value={value}
      onChange={e=>change(e.target.value)}>{items.map(([key,name])=><option value={key} key={key}>{name}</option>)}</select></label>;
  }
  async function download(format:string) {
    if (!data) return;
    try { await downloadFileFromApi(path+'&format='+format,data.title.replace(/[^\w .-]/g,'_')+'.'+format); }
    catch(e) {setError(e instanceof Error ? e.message : 'Download failed');}
  }
  return <AppShell><section className="space-y-4">
    <div className="grid gap-3 rounded border bg-white p-4 sm:grid-cols-3">
      {select('Report',kind,Object.entries(options?.titles ?? {}),setKind)}
      {select('Academic year',term?.year ?? '',Array.from(new Map(options?.terms.map(t=>[t.year,t.label]))),
        year=>selectTerm(options?.terms.find(t=>t.year===year)))}
      {select('Semester',term?.semester ?? '',(options?.terms ?? []).filter(t=>t.year===term?.year).map(t=>[t.semester,t.name]),
        sem=>selectTerm(options?.terms.find(t=>t.semester===sem)))}
      {select('Section',section,[['','All sections'],...new Map(offers.map(o=>[o.section_id,o.section]))],v=>{setSection(v);setSubject('');})}
      {select('Subject',subject,[['','All subjects'],...new Map(offers.filter(o=>!section || section===o.section_id).map(o=>[o.subject_id,o.subject]))],setSubject)}
      <label>From <input type="date" value={from} max={to || undefined} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Through <input type="date" value={to} min={from || undefined} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    {error && <p role="alert">{error}</p>}
    {data ? <div className="space-y-3 rounded border bg-white p-4">
      <h2 className="text-lg font-semibold">{data.title}</h2>
      {data.note && <p>{data.note}</p>}
      {user?.role==='ADMIN' && data.weights && <fieldset disabled={saving} className="space-x-4">
        <legend>Institution attendance settings</legend>
        {(['late','excused'] as const).map(mark=><label key={mark}><input type="checkbox" checked={data.weights![mark]}
          onChange={e=>void changeWeight(mark,e.target.checked)}/> Count {mark} as present</label>)}
      </fieldset>}
      <div className="flex gap-3">{['xlsx','pdf'].map(f=><button key={f} className="rounded border px-3 py-1"
        onClick={()=>void download(f)}>Export {f==='xlsx'?'Excel':'PDF'}</button>)}</div>
      {data.rows.length ? <div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr>
        {Object.keys(data.rows[0]!).map(k=><th key={k} className="p-2">{k}</th>)}</tr></thead>
        <tbody>{data.rows.map((r,i)=><tr className="border-t" key={i}>{Object.entries(r).map(([k,v])=><td className="p-2" key={k}>{v}</td>)}</tr>)}</tbody>
      </table></div> : <p>No matching records.</p>}
    </div> : !error && (options && !term ? <p>No semesters available.</p> :
      <div role="status" aria-label="Loading report"><Skeleton className="h-24 w-full"/></div>)}
  </section></AppShell>;
}
