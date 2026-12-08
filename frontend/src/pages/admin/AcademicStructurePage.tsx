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

interface Department {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}
interface Program {
  id: string;
  departmentCode: string;
  code: string;
  name: string;
  degreeType: string;
  durationYears: number;
}
interface AcademicYear {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}
interface Semester {
  id: string;
  academicYearLabel: string;
  code: string;
  name: string;
  semesterNumber: number;
  termType: string;
  isCurrent: boolean;
}
interface Section {
  id: string;
  programCode: string;
  semesterCode: string;
  batchLabel: string;
  name: string;
  defaultRoom: string | null;
}

export function AcademicStructurePage() {
  const { showToast } = useToast();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [sections, setSections] = useState<Section[]>([]);

  const [deptForm, setDeptForm] = useState({ code: '', name: '' });
  const [progForm, setProgForm] = useState({
    departmentId: '',
    code: '',
    name: '',
    degreeType: 'UG',
    durationYears: '4',
  });
  const [yearForm, setYearForm] = useState({
    label: '',
    startDate: '2027-07-01',
    endDate: '2028-05-31',
    isCurrent: false,
  });
  const [semForm, setSemForm] = useState({
    academicYearId: '',
    code: '',
    name: '',
    semesterNumber: '1',
    termType: 'ODD',
    startDate: '2026-07-15',
    endDate: '2026-12-20',
    isCurrent: false,
  });
  const [secForm, setSecForm] = useState({
    programId: '',
    semesterId: '',
    batchLabel: '2024-2028',
    name: '',
    defaultRoom: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const [d, p, y, sem, sec] = await Promise.all([
        apiRequest<{ items: Department[] }>('/admin/departments'),
        apiRequest<{ items: Program[] }>('/admin/programs'),
        apiRequest<{ items: AcademicYear[] }>('/admin/academic-years'),
        apiRequest<{ items: Semester[] }>('/admin/semesters'),
        apiRequest<{ items: Section[] }>('/admin/sections'),
      ]);
      setDepartments(d.items);
      setPrograms(p.items);
      setYears(y.items);
      setSemesters(sem.items);
      setSections(sec.items);

      setProgForm((prev) => ({ ...prev, departmentId: prev.departmentId || d.items[0]?.id || '' }));
      setSemForm((prev) => ({ ...prev, academicYearId: prev.academicYearId || y.items[0]?.id || '' }));
      setSecForm((prev) => ({
        ...prev,
        programId: prev.programId || p.items[0]?.id || '',
        semesterId: prev.semesterId || sem.items[0]?.id || '',
      }));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load structure');
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const submit = async (e: React.FormEvent, url: string, body: unknown, msg: string, reset?: () => void) => {
    e.preventDefault();
    try {
      await apiRequest(url, { method: 'POST', body });
      showToast('success', msg);
      reset?.();
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Operation failed');
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Departments */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">Departments</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) =>
                  submit(e, '/admin/departments', deptForm, 'Department created', () =>
                    setDeptForm({ code: '', name: '' }),
                  )
                }
                className="flex flex-wrap gap-2 items-end"
              >
                <div className="w-28">
                  <Label htmlFor="dept-code">Code</Label>
                  <Input
                    id="dept-code"
                    required
                    placeholder="IT"
                    value={deptForm.code}
                    onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                  />
                </div>
                <div className="flex-1 min-w-[180px]">
                  <Label htmlFor="dept-name">Department Name</Label>
                  <Input
                    id="dept-name"
                    required
                    placeholder="Information Technology"
                    value={deptForm.name}
                    onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                  />
                </div>
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </form>
              <ul className="divide-y divide-slate-100 text-sm">
                {departments.map((d) => (
                  <li key={d.id} className="flex justify-between py-2">
                    <span>
                      <strong className="font-mono">{d.code}</strong> — {d.name}
                    </span>
                    <Badge variant={d.isActive ? 'success' : 'neutral'}>
                      {d.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Programs */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">Programs / Courses</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) =>
                  submit(
                    e,
                    '/admin/programs',
                    { ...progForm, durationYears: Number(progForm.durationYears) },
                    'Program created',
                    () => setProgForm((p) => ({ ...p, code: '', name: '' })),
                  )
                }
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                <div>
                  <Label htmlFor="prog-dept">Department</Label>
                  <Select
                    id="prog-dept"
                    value={progForm.departmentId}
                    onChange={(e) => setProgForm({ ...progForm, departmentId: e.target.value })}
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="prog-code">Program Code</Label>
                  <Input
                    id="prog-code"
                    required
                    placeholder="BTECH-IT"
                    value={progForm.code}
                    onChange={(e) => setProgForm({ ...progForm, code: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2 flex gap-2 items-end">
                  <div className="flex-1">
                    <Label htmlFor="prog-name">Program Name</Label>
                    <Input
                      id="prog-name"
                      required
                      placeholder="B.Tech Information Technology"
                      value={progForm.name}
                      onChange={(e) => setProgForm({ ...progForm, name: e.target.value })}
                    />
                  </div>
                  <Button type="submit">
                    <Plus className="h-4 w-4" /> Add
                  </Button>
                </div>
              </form>
              <ul className="divide-y divide-slate-100 text-sm">
                {programs.map((p) => (
                  <li key={p.id} className="flex justify-between py-2">
                    <span>
                      <strong className="font-mono">{p.code}</strong> — {p.name}
                    </span>
                    <Badge variant="neutral">{p.departmentCode}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Academic Years & Semesters */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Academic Years &amp; Semesters
              </h2>
            </CardHeader>
            <CardContent className="space-y-5">
              <form
                onSubmit={(e) =>
                  submit(e, '/admin/academic-years', yearForm, 'Academic year added', () =>
                    setYearForm((y) => ({ ...y, label: '' })),
                  )
                }
                className="flex flex-wrap gap-2 items-end border-b border-slate-100 pb-4"
              >
                <div className="w-32">
                  <Label htmlFor="ay-label">AY Label</Label>
                  <Input
                    id="ay-label"
                    required
                    placeholder="2027-2028"
                    value={yearForm.label}
                    onChange={(e) => setYearForm({ ...yearForm, label: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="ay-start">Start</Label>
                  <Input
                    id="ay-start"
                    type="date"
                    required
                    value={yearForm.startDate}
                    onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="ay-end">End</Label>
                  <Input
                    id="ay-end"
                    type="date"
                    required
                    value={yearForm.endDate}
                    onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })}
                  />
                </div>
                <Button type="submit" size="sm">
                  Add Year
                </Button>
              </form>

              <form
                onSubmit={(e) =>
                  submit(
                    e,
                    '/admin/semesters',
                    { ...semForm, semesterNumber: Number(semForm.semesterNumber) },
                    'Semester added',
                    () => setSemForm((s) => ({ ...s, code: '', name: '' })),
                  )
                }
                className="grid grid-cols-2 gap-2"
              >
                <div>
                  <Label htmlFor="sem-ay">Academic Year</Label>
                  <Select
                    id="sem-ay"
                    value={semForm.academicYearId}
                    onChange={(e) => setSemForm({ ...semForm, academicYearId: e.target.value })}
                  >
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="sem-code">Semester Code</Label>
                  <Input
                    id="sem-code"
                    required
                    placeholder="2026-27-SEM7"
                    value={semForm.code}
                    onChange={(e) => setSemForm({ ...semForm, code: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sem-name">Name</Label>
                  <Input
                    id="sem-name"
                    required
                    placeholder="Semester VII"
                    value={semForm.name}
                    onChange={(e) => setSemForm({ ...semForm, name: e.target.value })}
                  />
                </div>
                <div className="flex gap-2 items-end">
                  <div className="w-20">
                    <Label htmlFor="sem-num">Sem #</Label>
                    <Input
                      id="sem-num"
                      type="number"
                      min={1}
                      max={12}
                      value={semForm.semesterNumber}
                      onChange={(e) =>
                        setSemForm({ ...semForm, semesterNumber: e.target.value })
                      }
                    />
                  </div>
                  <div className="flex-1">
                    <Label htmlFor="sem-term">Term</Label>
                    <Select
                      id="sem-term"
                      value={semForm.termType}
                      onChange={(e) => setSemForm({ ...semForm, termType: e.target.value })}
                    >
                      <option value="ODD">ODD</option>
                      <option value="EVEN">EVEN</option>
                      <option value="SUMMER">SUMMER</option>
                    </Select>
                  </div>
                  <Button type="submit" size="sm">
                    Add
                  </Button>
                </div>
              </form>

              <ul className="divide-y divide-slate-100 text-sm">
                {semesters.map((s) => (
                  <li key={s.id} className="flex justify-between py-2">
                    <span>
                      <strong className="font-mono">{s.code}</strong> — {s.name}
                    </span>
                    {s.isCurrent && <Badge variant="navy">Current</Badge>}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Sections */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">Sections</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={(e) =>
                  submit(e, '/admin/sections', secForm, 'Section created', () =>
                    setSecForm((s) => ({ ...s, name: '', defaultRoom: '' })),
                  )
                }
                className="grid grid-cols-2 gap-2"
              >
                <div>
                  <Label htmlFor="sec-prog">Program</Label>
                  <Select
                    id="sec-prog"
                    value={secForm.programId}
                    onChange={(e) => setSecForm({ ...secForm, programId: e.target.value })}
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="sec-sem">Semester</Label>
                  <Select
                    id="sec-sem"
                    value={secForm.semesterId}
                    onChange={(e) => setSecForm({ ...secForm, semesterId: e.target.value })}
                  >
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="sec-batch">Batch</Label>
                  <Input
                    id="sec-batch"
                    required
                    value={secForm.batchLabel}
                    onChange={(e) => setSecForm({ ...secForm, batchLabel: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sec-name">Section Name</Label>
                  <Input
                    id="sec-name"
                    required
                    placeholder="C"
                    value={secForm.name}
                    onChange={(e) => setSecForm({ ...secForm, name: e.target.value })}
                  />
                </div>
                <div className="col-span-2 flex gap-2 items-end">
                  <div className="flex-1">
                    <Label htmlFor="sec-room">Default Room</Label>
                    <Input
                      id="sec-room"
                      placeholder="VKJ-303"
                      value={secForm.defaultRoom}
                      onChange={(e) => setSecForm({ ...secForm, defaultRoom: e.target.value })}
                    />
                  </div>
                  <Button type="submit">
                    <Plus className="h-4 w-4" /> Add Section
                  </Button>
                </div>
              </form>
              <ul className="divide-y divide-slate-100 text-sm">
                {sections.map((s) => (
                  <li key={s.id} className="flex justify-between py-2">
                    <span>
                      <strong>{s.programCode}</strong> · Sec {s.name} ({s.batchLabel}) ·{' '}
                      {s.semesterCode}
                    </span>
                    <span className="text-xs text-slate-500">{s.defaultRoom || '—'}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
