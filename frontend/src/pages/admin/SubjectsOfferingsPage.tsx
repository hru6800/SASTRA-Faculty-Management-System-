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
  Input,
  Label,
  Select,
} from '../../components/ui/Primitives';

interface Dept {
  id: string;
  code: string;
}
interface Subject {
  id: string;
  code: string;
  name: string;
  credits: string | null;
  subjectType: string;
  departmentCode: string;
}
interface AcademicYear {
  id: string;
  label: string;
}
interface Semester {
  id: string;
  code: string;
  name: string;
}
interface Section {
  id: string;
  programCode: string;
  name: string;
  batchLabel: string;
  semesterCode: string;
}
interface Offering {
  id: string;
  subjectCode: string;
  subjectName: string;
  semesterCode: string;
  programCode: string;
  sectionName: string;
  batchLabel: string;
}

export function SubjectsOfferingsPage() {
  const { showToast } = useToast();
  const [depts, setDepts] = useState<Dept[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [offerings, setOfferings] = useState<Offering[]>([]);

  const [subForm, setSubForm] = useState({
    departmentId: '',
    code: '',
    name: '',
    credits: '3',
    subjectType: 'THEORY',
  });
  const [offForm, setOffForm] = useState({
    subjectId: '',
    academicYearId: '',
    semesterId: '',
    sectionId: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const [d, sub, ay, sem, sec, off] = await Promise.all([
        apiRequest<{ items: Dept[] }>('/admin/departments'),
        apiRequest<{ items: Subject[] }>('/admin/subjects'),
        apiRequest<{ items: AcademicYear[] }>('/admin/academic-years'),
        apiRequest<{ items: Semester[] }>('/admin/semesters'),
        apiRequest<{ items: Section[] }>('/admin/sections'),
        apiRequest<{ items: Offering[] }>('/admin/offerings'),
      ]);
      setDepts(d.items);
      setSubjects(sub.items);
      setYears(ay.items);
      setSemesters(sem.items);
      setSections(sec.items);
      setOfferings(off.items);

      setSubForm((p) => ({ ...p, departmentId: p.departmentId || d.items[0]?.id || '' }));
      setOffForm((p) => ({
        subjectId: p.subjectId || sub.items[0]?.id || '',
        academicYearId: p.academicYearId || ay.items[0]?.id || '',
        semesterId: p.semesterId || sem.items[0]?.id || '',
        sectionId: p.sectionId || sec.items[0]?.id || '',
      }));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load subjects');
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/subjects', {
        method: 'POST',
        body: {
          ...subForm,
          credits: subForm.credits ? Number(subForm.credits) : null,
        },
      });
      showToast('success', `Subject ${subForm.code} created`);
      setSubForm((p) => ({ ...p, code: '', name: '' }));
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create subject');
    }
  };

  const handleCreateOffering = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/offerings', {
        method: 'POST',
        body: offForm,
      });
      showToast('success', 'Subject offering created');
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create offering');
    }
  };

  return (
    <AppShell>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">Subjects Catalog</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateSubject} className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="sub-dept">Department</Label>
                <Select
                  id="sub-dept"
                  value={subForm.departmentId}
                  onChange={(e) => setSubForm({ ...subForm, departmentId: e.target.value })}
                >
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="sub-code">Subject Code</Label>
                <Input
                  id="sub-code"
                  required
                  placeholder="CSE305"
                  value={subForm.code}
                  onChange={(e) => setSubForm({ ...subForm, code: e.target.value })}
                />
              </div>
              <div className="col-span-2">
                <Label htmlFor="sub-name">Subject Name</Label>
                <Input
                  id="sub-name"
                  required
                  placeholder="Compiler Design"
                  value={subForm.name}
                  onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="sub-type">Type</Label>
                <Select
                  id="sub-type"
                  value={subForm.subjectType}
                  onChange={(e) => setSubForm({ ...subForm, subjectType: e.target.value })}
                >
                  <option value="THEORY">THEORY</option>
                  <option value="LAB">LAB</option>
                  <option value="ELECTIVE">ELECTIVE</option>
                  <option value="PROJECT">PROJECT</option>
                </Select>
              </div>
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Label htmlFor="sub-credits">Credits</Label>
                  <Input
                    id="sub-credits"
                    type="number"
                    step="0.5"
                    value={subForm.credits}
                    onChange={(e) => setSubForm({ ...subForm, credits: e.target.value })}
                  />
                </div>
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </div>
            </form>

            <ul className="divide-y divide-slate-100 text-sm">
              {subjects.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-mono font-semibold">{s.code}</span> — {s.name}
                  </div>
                  <Badge variant="navy">{s.subjectType}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">
              Subject Offerings (Semester + Section)
            </h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateOffering} className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label htmlFor="off-sub">Subject</Label>
                <Select
                  id="off-sub"
                  value={offForm.subjectId}
                  onChange={(e) => setOffForm({ ...offForm, subjectId: e.target.value })}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="off-ay">Academic Year</Label>
                <Select
                  id="off-ay"
                  value={offForm.academicYearId}
                  onChange={(e) => setOffForm({ ...offForm, academicYearId: e.target.value })}
                >
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="off-sem">Semester</Label>
                <Select
                  id="off-sem"
                  value={offForm.semesterId}
                  onChange={(e) => setOffForm({ ...offForm, semesterId: e.target.value })}
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="col-span-2 flex gap-2 items-end">
                <div className="flex-1">
                  <Label htmlFor="off-sec">Section</Label>
                  <Select
                    id="off-sec"
                    value={offForm.sectionId}
                    onChange={(e) => setOffForm({ ...offForm, sectionId: e.target.value })}
                  >
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.programCode} · Sec {s.name} ({s.batchLabel}) · {s.semesterCode}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Offer
                </Button>
              </div>
            </form>

            <ul className="divide-y divide-slate-100 text-sm">
              {offerings.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <span>
                    <strong className="font-mono">{o.subjectCode}</strong> ({o.subjectName})
                  </span>
                  <Badge variant="neutral">
                    {o.programCode} · Sec {o.sectionName} · {o.semesterCode}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
