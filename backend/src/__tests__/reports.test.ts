import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { sql } from 'drizzle-orm';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import { seedDatabase } from '../db/seed.js';
import { attendancePercentage } from '../routes/reports.js';

let ctx:DatabaseContext;
let agent:ReturnType<typeof request.agent>;
let filters:{year:string; semester:string};
let foreignSection:string;
beforeAll(async()=>{
  const env = {...loadEnv(),AUTH_PROVIDER:'local' as const,COOKIE_SECURE:false};
  ctx = await createDatabase(env,{inMemory:true});
  await seedDatabase(ctx);
  agent = request.agent(createApp(ctx.db,env));
  const csrf = await agent.get('/api/auth/csrf');
  await agent.post('/api/auth/login').set('X-CSRF-Token',csrf.body.csrfToken)
    .send({identifier:'SASTRA-FAC-101',password:'SastraFaculty#2026'}).expect(200);
  const [enrollment] = (await ctx.db.execute(sql`select e.* from student_enrollments e join students s on s.id=e.student_id
    where s.application_number='002400202' and e.status='ENROLLED'`)).rows;
  filters={year:String(enrollment!.academic_year_id),semester:String(enrollment!.semester_id)};
  foreignSection=String(enrollment!.section_id);
});
afterAll(async()=>{await ctx.close();});
it('applies the institution Late and Excused weights to marked records',()=>{
  expect(attendancePercentage(1,1,2,5,true,true)).toBe(80);
  expect(attendancePercentage(1,1,2,5,true,false)).toBe(40);
  expect(attendancePercentage(1,1,2,5,false,true)).toBe(60);
  expect(attendancePercentage(1,1,2,5,false,false)).toBe(20);
  expect(attendancePercentage(0,0,0,0,true,true)).toBeNull();
});
it('denies a different faculty section for preview and both exports',async()=>{
  for (const format of [undefined,'xlsx','pdf']) {
    await agent.get('/api/reports/roster').query({...filters,section:foreignSection,format}).expect(403);
  }
});
it('exports only students from permitted offerings even without a section filter',async()=>{
  const report=await agent.get('/api/reports/roster').query({...filters,format:'xlsx'}).buffer(true)
    .parse((res,done)=>{const chunks:Buffer[]=[];res.on('data',chunk=>chunks.push(Buffer.from(chunk)));res.on('end',()=>done(null,Buffer.concat(chunks)));})
    .expect(200);
  const book=XLSX.read(report.body,{type:'buffer'});
  const rows=XLSX.utils.sheet_to_json<string[]>(book.Sheets.Report!,{header:1});
  const header=rows.findIndex(row=>row.includes('Application No.'));
  expect(header).toBeGreaterThan(0);
  const column=rows[header]!.indexOf('Application No.');
  expect(new Set(rows.slice(header+1).map(row=>row[column]))).toEqual(new Set(['BTMTI2400101']));
});
it('renders each report preview, workbook and PDF',async()=>{
  for(const kind of ['sheet','percentage','pending','roster','timetable','imports']) {
    await agent.get('/api/reports/'+kind).query(filters).expect(200);
    await agent.get('/api/reports/'+kind).query({...filters,format:'xlsx'}).expect('Content-Type',/spreadsheet/).expect(200);
    await agent.get('/api/reports/'+kind).query({...filters,format:'pdf'}).expect('Content-Type',/pdf/).expect(200);
  }
});
