import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  ImportMode,
  ImportValidationResult,
  SheetParseResult,
  TargetStudentField,
} from '@sastra/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  ApiClientError,
  apiFormDataRequest,
  apiRequest,
  downloadFileFromApi,
} from '../lib/api';
import { AppShell } from '../components/layout/AppShell';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Label,
  Select,
} from '../components/ui/Primitives';

interface ContextOptions {
  departments: Array<{ id: string; code: string; name: string }>;
  programs: Array<{ id: string; departmentId: string; code: string; name: string }>;
  academicYears: Array<{ id: string; label: string; isCurrent: boolean }>;
  semesters: Array<{
    id: string;
    academicYearId: string;
    code: string;
    name: string;
    isCurrent: boolean;
  }>;
  sections: Array<{
    id: string;
    programId: string;
    semesterId: string;
    batchLabel: string;
    name: string;
  }>;
  subjects: Array<{ id: string; departmentId: string; code: string; name: string }>;
}

interface ImportHistoryRow {
  id: string;
  filename: string;
  sheetName: string;
  headerRow: number;
  importMode: string;
  expectedTotalCount: number | null;
  rowsRead: number;
  validRows: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  duplicateCount: number;
  failedCount: number;
  status: string;
  createdAt: string;
  uploaderEmail: string;
  uploaderName: string | null;
  departmentCode: string | null;
  programCode: string | null;
  semesterCode: string | null;
  sectionName: string | null;
}

const TARGET_FIELD_OPTIONS: Array<{ value: TargetStudentField; label: string }> = [
  { value: 'IGNORE', label: 'Ignore Column' },
  { value: 'APPLICATION_NUMBER', label: 'Application No. (Required Unique ID)' },
  { value: 'STUDENT_NAME', label: 'Student Name (Required)' },
  { value: 'REGISTER_NUMBER', label: 'Register No. (Optional)' },
  { value: 'DEPARTMENT', label: 'Department (Optional)' },
  { value: 'PROGRAM', label: 'Program (Optional)' },
  { value: 'BATCH', label: 'Batch (Optional)' },
  { value: 'SEMESTER', label: 'Semester (Optional)' },
  { value: 'SECTION', label: 'Section (Optional)' },
  { value: 'COLLEGE_EMAIL', label: 'College Email (Optional)' },
  { value: 'PHONE', label: 'Phone (Optional)' },
  { value: 'SUBJECT_CODE', label: 'Subject Code (Optional)' },
  { value: 'MARKS', label: 'Marks (Optional)' },
  { value: 'GRADE', label: 'Grade (Optional)' },
];

export function ExcelImportPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const canImport =
    user?.role === 'ADMIN' || Boolean(user?.facultyProfile?.canImportExcel);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [parsed, setParsed] = useState<SheetParseResult | null>(null);
  const [headerRowInput, setHeaderRowInput] = useState<number>(1);
  const [columnMapping, setColumnMapping] = useState<Record<string, TargetStudentField>>({});
  const [importMode, setImportMode] = useState<ImportMode>('ADD_OR_UPDATE_ENROLLMENT');

  const [options, setOptions] = useState<ContextOptions | null>(null);
  const [context, setContext] = useState({
    departmentId: '',
    programId: '',
    academicYearId: '',
    semesterId: '',
    sectionId: '',
    batchLabel: '',
    subjectId: '',
  });

  const [validation, setValidation] = useState<ImportValidationResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finalResult, setFinalResult] = useState<{
    jobId: string;
    status: string;
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
  } | null>(null);

  const [history, setHistory] = useState<ImportHistoryRow[]>([]);

  const loadMeta = useCallback(async () => {
    if (!canImport) return;
    try {
      const [ctxRes, histRes] = await Promise.all([
        apiRequest<ContextOptions>('/imports/context-options'),
        apiRequest<{ items: ImportHistoryRow[] }>('/imports/history'),
      ]);
      setOptions(ctxRes);
      setHistory(histRes.items);

      const defaultDept = ctxRes.departments[0]?.id || '';
      const defaultProg =
        ctxRes.programs.find((p) => p.departmentId === defaultDept)?.id ||
        ctxRes.programs[0]?.id ||
        '';
      const defaultAy =
        ctxRes.academicYears.find((y) => y.isCurrent)?.id ||
        ctxRes.academicYears[0]?.id ||
        '';
      const defaultSem =
        ctxRes.semesters.find((s) => s.isCurrent && s.academicYearId === defaultAy)?.id ||
        ctxRes.semesters[0]?.id ||
        '';
      const defaultSec =
        ctxRes.sections.find(
          (s) => s.programId === defaultProg && s.semesterId === defaultSem,
        ) || ctxRes.sections[0];

      setContext((prev) => ({
        departmentId: prev.departmentId || defaultDept,
        programId: prev.programId || defaultProg,
        academicYearId: prev.academicYearId || defaultAy,
        semesterId: prev.semesterId || defaultSem,
        sectionId: prev.sectionId || defaultSec?.id || '',
        batchLabel: prev.batchLabel || defaultSec?.batchLabel || '',
        subjectId: prev.subjectId || '',
      }));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load import options');
    }
  }, [canImport, showToast]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  if (!canImport) {
    return (
      <AppShell>
        <Card className="max-w-lg mx-auto mt-8">
          <CardContent className="p-6 text-center space-y-3">
            <ShieldAlert className="h-10 w-10 text-red-600 mx-auto" />
            <h2 className="text-lg font-semibold text-slate-900">
              Excel Import Permission Required
            </h2>
            <p className="text-sm text-slate-600">
              Your account does not currently have Excel import authorization. Contact a
              SASTRA Administrator to enable import access or perform the import for you.
            </p>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  const parseFile = async (file: File, sheetName?: string, headerRow?: number) => {
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (sheetName) formData.append('sheetName', sheetName);
      if (headerRow) formData.append('headerRow', String(headerRow));

      const res = await apiFormDataRequest<{
        filename: string;
        sheetNames: string[];
        parsed: SheetParseResult;
      }>('/imports/parse', formData);

      setSheetNames(res.sheetNames);
      setParsed(res.parsed);
      setHeaderRowInput(res.parsed.headerRow);

      const initialMapping: Record<string, TargetStudentField> = {};
      for (const col of res.parsed.columns) {
        initialMapping[String(col.columnIndex)] = col.suggestedTarget;
      }
      setColumnMapping(initialMapping);
      setValidation(null);
      setFinalResult(null);
      setStep(2);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to parse workbook');
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async () => {
    if (!selectedFile || !parsed) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append(
        'options',
        JSON.stringify({
          sheetName: parsed.sheetName,
          headerRow: headerRowInput,
          importMode,
          columnMapping,
          context: {
            departmentId: context.departmentId || null,
            programId: context.programId || null,
            academicYearId: context.academicYearId || null,
            semesterId: context.semesterId || null,
            sectionId: context.sectionId || null,
            batchLabel: context.batchLabel || null,
            subjectId: context.subjectId || null,
          },
        }),
      );

      const res = await apiFormDataRequest<{ validation: ImportValidationResult }>(
        '/imports/validate',
        formData,
      );
      setValidation(res.validation);
      setStep(4);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!selectedFile || !parsed) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append(
        'options',
        JSON.stringify({
          sheetName: parsed.sheetName,
          headerRow: headerRowInput,
          importMode,
          columnMapping,
          context: {
            departmentId: context.departmentId || null,
            programId: context.programId || null,
            academicYearId: context.academicYearId || null,
            semesterId: context.semesterId || null,
            sectionId: context.sectionId || null,
            batchLabel: context.batchLabel || null,
            subjectId: context.subjectId || null,
          },
        }),
      );

      const res = await apiFormDataRequest<{
        jobId: string;
        status: string;
        validation: ImportValidationResult;
        importedCount: number;
        updatedCount: number;
        skippedCount: number;
      }>('/imports/execute', formData);

      setFinalResult(res);
      setConfirmOpen(false);
      setStep(5);
      showToast('success', 'Student workbook imported successfully.');
      await loadMeta();
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiClientError) {
        showToast('error', err.message);
      } else {
        showToast('error', 'Import failed and rolled back cleanly.');
      }
      await loadMeta();
    } finally {
      setBusy(false);
    }
  };

  const filteredPrograms =
    options?.programs.filter(
      (p) => !context.departmentId || p.departmentId === context.departmentId,
    ) ?? [];
  const filteredSemesters =
    options?.semesters.filter(
      (s) => !context.academicYearId || s.academicYearId === context.academicYearId,
    ) ?? [];
  const filteredSections =
    options?.sections.filter(
      (s) =>
        (!context.programId || s.programId === context.programId) &&
        (!context.semesterId || s.semesterId === context.semesterId),
    ) ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Stepper Header */}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              {[
                { num: 1, label: '1. Upload File' },
                { num: 2, label: '2. Sheet & Header Row' },
                { num: 3, label: '3. Map & Context' },
                { num: 4, label: '4. Validate & Review' },
                { num: 5, label: '5. Summary' },
              ].map((s) => (
                <span
                  key={s.num}
                  className={`rounded-full px-3 py-1 border ${
                    step === s.num
                      ? 'bg-navy-900 text-white border-navy-900'
                      : step > s.num
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200'
                  }`}
                >
                  {s.label}
                </span>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void downloadFileFromApi(
                  '/imports/template',
                  'SASTRA-Student-Import-Template.xlsx',
                )
              }
            >
              <Download className="h-4 w-4" />
              <span>Download Blank Template</span>
            </Button>
          </CardContent>
        </Card>

        {/* Step 1: Choose File */}
        {step === 1 && (
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Upload Student Excel Workbook (.xlsx or .xls)
              </h2>
              <p className="text-xs text-slate-500">
                Max 5 MB. Macro-enabled (.xlsm) files are blocked. Uploaded files are parsed
                in memory and never stored permanently.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="excel-file-input">Select Workbook</Label>
                <Input
                  id="excel-file-input"
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setSelectedFile(f);
                  }}
                />
              </div>

              {selectedFile && (
                <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-5 w-5 text-navy-900" />
                    <span className="font-medium text-slate-900">{selectedFile.name}</span>
                    <span className="text-xs text-slate-500">
                      ({Math.ceil(selectedFile.size / 1024)} KB)
                    </span>
                  </div>
                  <Button
                    disabled={busy}
                    onClick={() => void parseFile(selectedFile)}
                  >
                    <Upload className="h-4 w-4" />
                    <span>{busy ? 'Parsing...' : 'Parse Workbook'}</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Step 2: Worksheet, Header Row Setting & Preview */}
        {step === 2 && parsed && selectedFile && (
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Worksheet &amp; Header Row Detection
                </h2>
                <p className="text-xs text-slate-500">
                  Auto-detected header row: <strong>Row {parsed.autoDetectedHeaderRow}</strong>.
                  Title rows above the header row are skipped automatically.
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Change File
                </Button>
                <Button onClick={() => setStep(3)}>Continue to Column Mapping</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="sheet-select">Worksheet</Label>
                  <Select
                    id="sheet-select"
                    value={parsed.sheetName}
                    onChange={(e) => void parseFile(selectedFile, e.target.value)}
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="header-row-input">Header Row (1-indexed)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="header-row-input"
                      type="number"
                      min={1}
                      max={100}
                      value={headerRowInput}
                      onChange={(e) => setHeaderRowInput(Number(e.target.value) || 1)}
                    />
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void parseFile(selectedFile, parsed.sheetName, headerRowInput)
                      }
                    >
                      Apply
                    </Button>
                  </div>
                </div>
                <div className="flex items-end">
                  {parsed.detectedTotalStudents !== null ? (
                    <div className="w-full rounded-md border border-navy-200 bg-navy-50 px-3 py-2 text-xs text-navy-900">
                      Detected metadata: <strong>Total Students: {parsed.detectedTotalStudents}</strong>
                    </div>
                  ) : (
                    <div className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      No &ldquo;Total Students&rdquo; metadata row detected
                    </div>
                  )}
                </div>
              </div>

              {parsed.skippedTitleRows.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="font-semibold text-slate-700 mb-1">
                    Skipped Title / Metadata Rows Above Header (Rows 1–{parsed.headerRow - 1}):
                  </div>
                  {parsed.skippedTitleRows.map((r) => (
                    <div key={r.rowNumber} className="text-slate-600">
                      Row {r.rowNumber}: {r.cells.filter(Boolean).join(' | ') || '(blank)'}
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Excel Row</th>
                      {parsed.headers.map((h, idx) => (
                        <th key={idx} className="px-3 py-2 font-semibold whitespace-nowrap">
                          {h || `(Col ${idx + 1})`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsed.previewRows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="px-3 py-2 font-mono text-slate-500">
                          {row.rowNumber}
                        </td>
                        {parsed.headers.map((_, idx) => (
                          <td key={idx} className="px-3 py-2 whitespace-nowrap">
                            {row.cells[idx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 3: Column Mapping, Whole-File Academic Context & Mode */}
        {step === 3 && parsed && (
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Column Mapping &amp; Whole-File Academic Context
                  </h2>
                  <p className="text-xs text-slate-500">
                    Application No. and Student Name are required. Serial (&ldquo;No.&rdquo;),
                    placeholder (&ldquo;Column1/2&rdquo;), and date/attendance columns are ignored.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setStep(2)}>
                    Back
                  </Button>
                  <Button disabled={busy} onClick={() => void handleValidate()}>
                    {busy ? 'Validating...' : 'Validate Records'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Column mapping table */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Excel Header</th>
                        <th className="px-4 py-2.5">Sample Value</th>
                        <th className="px-4 py-2.5">Mapped System Field</th>
                        <th className="px-4 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsed.columns.map((col) => {
                        const sample = parsed.previewRows[0]?.cells[col.columnIndex] ?? '';
                        const currentTarget =
                          columnMapping[String(col.columnIndex)] ?? 'IGNORE';
                        const isBlockedAttendance = Boolean(
                          col.autoIgnoredReason?.includes('never imported'),
                        );
                        return (
                          <tr key={col.columnIndex}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {col.headerText || `(Column ${col.columnIndex + 1})`}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                              {sample || '—'}
                            </td>
                            <td className="px-4 py-2.5">
                              <Select
                                aria-label={`Map column ${col.headerText || col.columnIndex + 1}`}
                                value={currentTarget}
                                disabled={isBlockedAttendance}
                                onChange={(e) =>
                                  setColumnMapping((prev) => ({
                                    ...prev,
                                    [String(col.columnIndex)]: e.target
                                      .value as TargetStudentField,
                                  }))
                                }
                              >
                                {TARGET_FIELD_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </Select>
                            </td>
                            <td className="px-4 py-2.5 text-xs">
                              {col.autoIgnoredReason ? (
                                <Badge variant="neutral">{col.autoIgnoredReason}</Badge>
                              ) : currentTarget === 'APPLICATION_NUMBER' ||
                                currentTarget === 'STUDENT_NAME' ? (
                                <Badge variant="navy">Required</Badge>
                              ) : (
                                <span className="text-slate-400">Optional</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Whole-file context selector */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Whole-File Academic Context (Applied to Imported Enrollments)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Used when the Excel sheet does not include department, program,
                      semester, or section columns (e.g. Section C / I-C).
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <Label htmlFor="ctx-dept">Department</Label>
                      <Select
                        id="ctx-dept"
                        value={context.departmentId}
                        onChange={(e) =>
                          setContext((prev) => ({
                            ...prev,
                            departmentId: e.target.value,
                            programId: '',
                            sectionId: '',
                          }))
                        }
                      >
                        <option value="">Select department</option>
                        {options?.departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.code} — {d.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="ctx-prog">Program</Label>
                      <Select
                        id="ctx-prog"
                        value={context.programId}
                        onChange={(e) =>
                          setContext((prev) => ({
                            ...prev,
                            programId: e.target.value,
                            sectionId: '',
                          }))
                        }
                      >
                        <option value="">Select program</option>
                        {filteredPrograms.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} — {p.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="ctx-ay">Academic Year</Label>
                      <Select
                        id="ctx-ay"
                        value={context.academicYearId}
                        onChange={(e) =>
                          setContext((prev) => ({
                            ...prev,
                            academicYearId: e.target.value,
                            semesterId: '',
                            sectionId: '',
                          }))
                        }
                      >
                        <option value="">Select academic year</option>
                        {options?.academicYears.map((y) => (
                          <option key={y.id} value={y.id}>
                            {y.label}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="ctx-sem">Semester</Label>
                      <Select
                        id="ctx-sem"
                        value={context.semesterId}
                        onChange={(e) =>
                          setContext((prev) => ({
                            ...prev,
                            semesterId: e.target.value,
                            sectionId: '',
                          }))
                        }
                      >
                        <option value="">Select semester</option>
                        {filteredSemesters.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="ctx-sec">Section (e.g. I-C)</Label>
                      <Select
                        id="ctx-sec"
                        value={context.sectionId}
                        onChange={(e) => {
                          const sec = options?.sections.find(
                            (x) => x.id === e.target.value,
                          );
                          setContext((prev) => ({
                            ...prev,
                            sectionId: e.target.value,
                            batchLabel: sec?.batchLabel || prev.batchLabel,
                          }));
                        }}
                      >
                        <option value="">Select section</option>
                        {filteredSections.map((s) => (
                          <option key={s.id} value={s.id}>
                            Section {s.name} (Batch {s.batchLabel})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="ctx-sub">Subject (Optional)</Label>
                      <Select
                        id="ctx-sub"
                        value={context.subjectId}
                        onChange={(e) =>
                          setContext((prev) => ({
                            ...prev,
                            subjectId: e.target.value,
                          }))
                        }
                      >
                        <option value="">Section-level roster (all subjects)</option>
                        {options?.subjects
                          .filter(
                            (sub) =>
                              !context.departmentId ||
                              sub.departmentId === context.departmentId,
                          )
                          .map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.code} — {sub.name}
                            </option>
                          ))}
                      </Select>
                    </div>

                    <div className="sm:col-span-2">
                      <Label htmlFor="ctx-mode">Import Mode</Label>
                      <Select
                        id="ctx-mode"
                        value={importMode}
                        onChange={(e) => setImportMode(e.target.value as ImportMode)}
                      >
                        <option value="ADD_OR_UPDATE_ENROLLMENT">
                          Add new students / update semester enrollment
                        </option>
                        <option value="ADD_NEW_ONLY">
                          Add new students only (skip existing)
                        </option>
                        <option value="UPDATE_PERMITTED_FIELDS">
                          Update permitted profile fields only (e.g. add Register No.)
                        </option>
                      </Select>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Step 4: Validation & Error Review */}
        {step === 4 && validation && (
          <div className="space-y-6">
            {validation.countMismatch && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900"
              >
                <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-sm">
                    Import Stopped: Total Students Count Mismatch
                  </h3>
                  <p className="mt-1 text-xs">
                    The sheet declares{' '}
                    <strong>Total Students: {validation.detectedTotalStudents}</strong>,
                    but <strong>{validation.counts.rowsRead}</strong> student rows were
                    parsed below row {validation.headerRow}. Fix the Excel file or header
                    row before importing.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Card>
                <CardContent className="py-3">
                  <div className="text-xs text-slate-500">Rows Read</div>
                  <div className="text-xl font-bold">{validation.counts.rowsRead}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="py-3">
                  <div className="text-xs text-slate-500">New Students</div>
                  <div className="text-xl font-bold text-emerald-700">
                    {validation.counts.newStudents}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="py-3">
                  <div className="text-xs text-slate-500">Updates / Enrollments</div>
                  <div className="text-xl font-bold text-navy-900">
                    {validation.counts.existingUpdates +
                      validation.counts.enrollmentUpdates}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="py-3">
                  <div className="text-xs text-slate-500">Duplicates (File / DB)</div>
                  <div className="text-xl font-bold text-amber-700">
                    {validation.counts.duplicatesInFile} / {validation.counts.duplicatesInDb}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="py-3">
                  <div className="text-xs text-slate-500">Blocking Errors</div>
                  <div className="text-xl font-bold text-red-600">
                    {validation.counts.errors}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Validation Results &amp; Row Preview
                  </h2>
                  <p className="text-xs text-slate-500">
                    Whole import runs inside one database transaction; any failure rolls
                    everything back.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(validation.errors.length > 0 || validation.warnings.length > 0) && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        void downloadFileFromApi(
                          '/imports/errors-csv',
                          'import-errors.csv',
                          {
                            method: 'POST',
                            body: {
                              issues: [...validation.errors, ...validation.warnings],
                            },
                          },
                        )
                      }
                    >
                      <Download className="h-4 w-4" />
                      <span>Download Error CSV</span>
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setStep(3)}>
                    Back to Mapping
                  </Button>
                  <Button
                    disabled={!validation.canConfirm || busy}
                    onClick={() => setConfirmOpen(true)}
                  >
                    Confirm &amp; Import
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {(validation.errors.length > 0 || validation.warnings.length > 0) && (
                  <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
                    {[...validation.errors, ...validation.warnings].map((issue, idx) => (
                      <div key={idx} className="flex items-start gap-2 px-3 py-2">
                        <Badge variant={issue.severity === 'ERROR' ? 'danger' : 'warning'}>
                          {issue.severity}
                        </Badge>
                        <span className="font-mono text-slate-500">
                          Row {issue.rowNumber}
                        </span>
                        <span className="text-slate-800">{issue.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Application No.</th>
                        <th className="px-3 py-2">Student Name</th>
                        <th className="px-3 py-2">Register No.</th>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {validation.preview.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-mono">
                            {row.applicationNumber || '—'}
                          </td>
                          <td className="px-3 py-2">{row.studentName || '—'}</td>
                          <td className="px-3 py-2 font-mono text-slate-500">
                            {row.registerNumber || 'No data'}
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant={
                                row.action === 'ERROR'
                                  ? 'danger'
                                  : row.action === 'NEW_STUDENT'
                                    ? 'success'
                                    : row.action === 'DUPLICATE' ||
                                        row.action === 'SKIPPED'
                                      ? 'warning'
                                      : 'navy'
                              }
                            >
                              {row.action}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-slate-500">
                            {row.notes.join('; ') || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Step 5: Final Summary */}
        {step === 5 && finalResult && (
          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Import Completed
                  </h2>
                  <p className="text-xs text-slate-500">
                    Job ID: {finalResult.jobId} · Status: {finalResult.status}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="rounded-md bg-emerald-50 p-3">
                  <div className="text-xs text-emerald-700">New Students Imported</div>
                  <div className="text-2xl font-bold text-emerald-900">
                    {finalResult.importedCount}
                  </div>
                </div>
                <div className="rounded-md bg-navy-50 p-3">
                  <div className="text-xs text-navy-700">Existing Updated / Enrolled</div>
                  <div className="text-2xl font-bold text-navy-900">
                    {finalResult.updatedCount}
                  </div>
                </div>
                <div className="rounded-md bg-slate-100 p-3">
                  <div className="text-xs text-slate-600">Skipped</div>
                  <div className="text-2xl font-bold text-slate-900">
                    {finalResult.skippedCount}
                  </div>
                </div>
              </div>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep(1);
                    setSelectedFile(null);
                    setParsed(null);
                    setValidation(null);
                    setFinalResult(null);
                  }}
                >
                  Import Another File
                </Button>
                <Link to="/students">
                  <Button>Open Student Search</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Import History */}
        <Card>
          <CardHeader className="flex items-center gap-2">
            <History className="h-4 w-4 text-navy-900" />
            <h2 className="text-base font-semibold text-slate-900">Import History</h2>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {history.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No Excel import jobs recorded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-4 py-2.5">File &amp; Sheet</th>
                    <th className="px-4 py-2.5">Uploader</th>
                    <th className="px-4 py-2.5">Mode / Context</th>
                    <th className="px-4 py-2.5">Counts</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                        {new Date(job.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{job.filename}</div>
                        <div className="text-slate-500">
                          Sheet: {job.sheetName} (Header row {job.headerRow})
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{job.uploaderName || job.uploaderEmail}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-mono">{job.importMode}</div>
                        <div className="text-slate-500">
                          {[job.programCode, job.semesterCode, job.sectionName]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        Read {job.rowsRead} · New {job.importedCount} · Upd {job.updatedCount} ·
                        Skip {job.skippedCount} · Fail {job.failedCount}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            job.status === 'COMPLETED' ? 'success' : 'danger'
                          }
                        >
                          {job.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void downloadFileFromApi(
                              `/imports/history/${job.id}/errors.csv`,
                              `import-${job.id.slice(0, 8)}-errors.csv`,
                            )
                          }
                        >
                          CSV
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
        open={confirmOpen}
        title="Confirm Student Import"
        description={`Proceed with importing ${validation?.counts.rowsRead ?? 0} rows using mode "${importMode}"? All changes execute in a single database transaction.`}
        confirmLabel="Run Import"
        confirmVariant="primary"
        busy={busy}
        onConfirm={() => void handleExecuteImport()}
        onCancel={() => setConfirmOpen(false)}
      />
    </AppShell>
  );
}
