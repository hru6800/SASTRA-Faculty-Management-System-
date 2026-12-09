import { Router } from 'express';
import { eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import * as XLSX from 'xlsx';
import PDFDocument from 'pdfkit';
import type { AppDatabase } from '../db/index.js';
import type { AppEnv } from '../config/env.js';
import { classSessions, institutionSettings } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { loadAndDeriveSessions } from './timetable.js';
import { getInstitutionalRuntimeSettings } from '../lib/settings.js';

const titles = { sheet: 'Class attendance sheet', percentage: 'Attendance percentage per student',
  pending: 'Pending attendance sessions', roster: 'Student roster', timetable: 'Faculty timetable', imports: 'Import history' };
const query = z.object({ year: z.string().uuid(), semester: z.string().uuid(), section: z.string().uuid().optional(),
  subject: z.string().uuid().optional(), from: z.string().date().optional(), to: z.string().date().optional(),
  format: z.enum(['xlsx','pdf']).optional() });
export function attendancePercentage(present: number, late: number, excused: number, marked: number, countLate: boolean, countExcused: boolean) {
  return marked ? Math.round(10000 * (present + (countLate ? late : 0) + (countExcused ? excused : 0)) / marked) / 100 : null;
}
function offerings(faculty: string | null) {
  return sql`select o.*, s.code as subject, s.subject_type, c.name as section from subject_offerings o
    join subjects s on s.id=o.subject_id join sections c on c.id=o.section_id
    where o.is_active and ${faculty === null ? sql`true` : sql`exists(select 1 from faculty_assignments a
      where a.is_active and a.faculty_id=${faculty} and a.subject_offering_id=o.id)`}`;
}
export function reportsRouter(db: AppDatabase, env: AppEnv) {
  const router = Router();
  router.use(requireAuth(db,env));
  router.use((req,_res,next) => {
    const user = req.authUser!;
    next(user.role === 'ADMIN' || (user.role === 'FACULTY' && user.facultyProfile?.id) ? undefined :
      new HttpError(403,'FORBIDDEN','Reports require faculty or administrator access.'));
  });
  router.get('/options',async(req,res,next)=>{
    try {
      const actor = req.authUser!;
      const terms = await db.execute(sql`select y.id as year, y.label, m.id as semester, m.name from semesters m
        join academic_years y on y.id=m.academic_year_id order by m.is_current desc,y.label desc,m.name`);
      const allowed = await db.execute(sql`select distinct academic_year_id, semester_id, section_id, section, subject_id, subject
        from (${offerings(actor.role === 'ADMIN' ? null : actor.facultyProfile!.id)}) permitted order by section, subject`);
      res.json({terms:terms.rows, offerings:allowed.rows, titles});
    } catch(e) { next(e); }
  });
  router.get('/:kind',async(req,res,next)=>{
    try {
      const kind = z.enum(['sheet','percentage','pending','roster','timetable','imports']).parse(req.params.kind);
      const q = query.parse(req.query);
      if (q.from && q.to && q.from > q.to) throw new HttpError(400,'DATE_RANGE','Start date must precede end date.');
      const actor = req.authUser!;
      const faculty = actor.role === 'ADMIN' ? null : actor.facultyProfile!.id;
      const result = await db.transaction(async tx=>{
        const term = (await tx.execute(sql`select y.label,m.name from semesters m join academic_years y on y.id=m.academic_year_id
          where y.id=${q.year} and m.id=${q.semester}`)).rows[0];
        if (!term) throw new HttpError(400,'TERM','Choose a semester in the selected academic year.');
        const scope = sql`select * from (${offerings(faculty)}) permitted where academic_year_id=${q.year} and semester_id=${q.semester}
          ${q.section ? sql`and section_id=${q.section}` : sql``} ${q.subject ? sql`and subject_id=${q.subject}` : sql``}`;
        if (faculty && (q.section || q.subject) && !(await tx.execute(sql`select id from (${scope}) o limit 1`)).rows.length)
          throw new HttpError(403,'FORBIDDEN','This selection is outside your assignments.');
        const title = [titles[kind],term.label,term.name].join(' - ');
        const settings = await getInstitutionalRuntimeSettings(tx);
        function dates(column: SQL) { return sql`${q.from ? sql`and ${column} >= ${q.from}::date` : sql``}
          ${q.to ? sql`and ${column} <= ${q.to}::date` : sql``}`; }
        let rows: Record<string,unknown>[] = [];
        let note = '';
        let weights: {late:boolean; excused:boolean} | undefined;
        if (kind === 'roster') {
          note = 'Date filters apply to the enrollment date.';
          rows = (await tx.execute(sql`select o.section as "Section",o.subject as "Subject",e.batch_label as "Batch",
            s.application_number as "Application No.",s.full_name as "Student" from (${scope}) o
            join student_enrollments e on e.section_id=o.section_id and e.semester_id=o.semester_id and e.academic_year_id=o.academic_year_id
            join students s on s.id=e.student_id where e.status='ENROLLED' and
            ((o.subject_type <> 'ELECTIVE' and not exists(select 1 from student_subject_enrollments x where x.subject_offering_id=o.id))
              or exists(select 1 from student_subject_enrollments x where x.subject_offering_id=o.id and x.student_enrollment_id=e.id))
            ${dates(sql`(e.created_at at time zone ${settings.timezone})::date`)} order by o.section,o.subject,s.application_number`)).rows;
        } else if (kind === 'imports') {
          rows = (await tx.execute(sql`select (j.created_at at time zone ${settings.timezone})::text as "Imported",j.filename as "File",
            c.name as "Section",j.status as "Status",j.imported_count as "Imported rows",j.failed_count as "Failed rows"
            from excel_import_jobs j left join sections c on c.id=j.section_id where j.academic_year_id=${q.year} and j.semester_id=${q.semester}
            ${q.section ? sql`and j.section_id=${q.section}` : sql``}
            ${faculty || q.subject ? sql`and exists(select 1 from (${scope}) o where o.section_id=j.section_id)` : sql``}
            ${faculty ? sql`and j.uploaded_by=${actor.id}` : sql``} ${dates(sql`(j.created_at at time zone ${settings.timezone})::date`)}
            order by j.created_at desc`)).rows;
        } else if (kind === 'sheet' || kind === 'percentage') {
          const entries = sql`from (${scope}) o join class_sessions c on c.subject_offering_id=o.id and c.section_id=o.section_id
            and c.semester_id=o.semester_id and c.academic_year_id=o.academic_year_id join attendance_sessions a on a.class_session_id=c.id
            join attendance_records r on r.attendance_session_id=a.id join students s on s.id=r.student_id
            where c.entry_type='TEACHING' and c.status='SCHEDULED' ${faculty ? sql`and c.faculty_id=${faculty}` : sql``} ${dates(sql`c.session_date`)}`;
          if (kind === 'sheet') rows = (await tx.execute(sql`select c.session_date::text as "Date",c.start_time as "Start",o.section as "Section",
            o.subject as "Subject",s.application_number as "Application No.",s.full_name as "Student",r.status as "Attendance"
            ${entries} order by c.session_date,c.start_time,o.subject,s.application_number`)).rows;
          else {
            const rules = await tx.select().from(institutionSettings).where(inArray(institutionSettings.key,['late_counts_as_present','excused_counts_as_present']));
            const enabled = (key:string)=>rules.find(r=>r.key===key)?.value === true;
            const late = enabled('late_counts_as_present'), excused = enabled('excused_counts_as_present');
            weights = {late,excused};
            note = 'Percentage = 100 × (Present' + (late ? ' + Late' : '') + (excused ? ' + Excused' : '') +
              ') / all marked records. Unmarked records are excluded. An empty denominator is shown as N/A.';
            const counts = await tx.execute(sql`select s.application_number,s.full_name,count(*) filter(where status_mark <> 'UNMARKED') as marked,
              count(*) filter(where status_mark='PRESENT') as present,count(*) filter(where status_mark='LATE') as late,
              count(*) filter(where status_mark='EXCUSED') as excused from (select s.application_number,s.full_name,r.status as status_mark ${entries}) s
              group by s.application_number,s.full_name order by s.application_number`);
            rows = counts.rows.map(r=>({'Application No.':r.application_number,Student:r.full_name,Marked:Number(r.marked),
              'Attendance %':attendancePercentage(Number(r.present),Number(r.late),Number(r.excused),Number(r.marked),late,excused) ?? 'N/A'}));
          }
        } else {
          const conditions = [eq(classSessions.academicYearId,q.year),eq(classSessions.semesterId,q.semester)];
          if (faculty) conditions.push(eq(classSessions.facultyId,faculty));
          if (q.section) conditions.push(eq(classSessions.sectionId,q.section));
          if (faculty || q.subject) {
            const permitted = sql`${classSessions.subjectOfferingId} in (select id from (${scope}) o)`;
            conditions.push(q.subject || q.section ? permitted : or(permitted,eq(classSessions.entryType,'MENTOR_MEETING'))!);
          }
          if (q.from) conditions.push(gte(classSessions.sessionDate,q.from));
          if (q.to) conditions.push(lte(classSessions.sessionDate,q.to));
          const {sessions} = await loadAndDeriveSessions(tx,conditions,settings);
          rows = sessions.filter(s=>kind==='timetable' || ['PENDING','NOT_TAKEN'].includes(s.derivedStatus.attendanceStatus))
            .map(s=>({Date:s.sessionDate,Start:s.startTime,End:s.endTime,Faculty:s.facultyName,Section:s.sectionName,
              Class:s.subjectCode ?? s.title,Room:s.room,Status:s.derivedStatus.attendanceStatusLabel}));
        }
        return {title,note,rows,weights};
      });
      if (!q.format) { res.json(result); return; }
      const filename = result.title.replace(/[^\w .-]/g,'_')+'.'+q.format;
      res.attachment(filename);
      const headers = Object.keys(result.rows[0] ?? {});
      const table = result.rows.map(row=>headers.map(key=>row[key] ?? ''));
      if (q.format==='xlsx') {
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([[result.title],...(result.note ? [[result.note]] : []),
          ...(headers.length ? [headers,...table] : [['No matching records']])]),'Report');
        res.send(XLSX.write(book,{type:'buffer',bookType:'xlsx'}));
      } else {
        const doc = new PDFDocument({layout:'landscape',margin:36,info:{Title:result.title}});
        doc.pipe(res); doc.fontSize(16).text(result.title).moveDown();
        doc.fontSize(9);
        if (result.note) doc.text(result.note).moveDown();
        if (headers.length) doc.table({data:[headers,...table.map(row=>row.map(String))]});
        else doc.text('No matching records');
        doc.end();
      }
    } catch(e) { next(e); }
  });
  return router;
}
