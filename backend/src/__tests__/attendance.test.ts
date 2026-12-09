import { randomUUID } from 'node:crypto';
import { expect, it, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import { seedDatabase } from '../db/seed.js';
import { createApp } from '../app.js';
import type { AppEnv } from '../config/env.js';
import { classSessions, students, studentEnrollments, auditLogs, attendanceRecords } from '../db/schema.js';

const testEnv: AppEnv = {
  NODE_ENV: 'test',
  PORT: 4000,
  FRONTEND_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: '',
  PGLITE_DATA_DIR: '',
  AUTH_PROVIDER: 'local',
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
  SESSION_SECRET: 'test-only-session-secret-minimum-32-chars',
  SESSION_TTL_HOURS: 12,
  COOKIE_SECURE: false,
  LOGIN_RATE_LIMIT_WINDOW_MS: 60_000,
  LOGIN_RATE_LIMIT_MAX_ATTEMPTS: 200,
};
let ctx: DatabaseContext;
let app: ReturnType<typeof createApp>;
  async function loginAs(identifier: string, password: string) {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken as string;
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ identifier, password });
    return {
      agent,
      csrfToken: (loginRes.body.csrfToken as string) || csrfToken,
    };
  }


let fac: Awaited<ReturnType<typeof loginAs>>, admin: typeof fac, other: typeof fac;
let id: string, studentId: string;
const route = () => '/api/attendance/' + id;
const post = (user: typeof fac, body: object, target = route()) => user.agent.post(target).set('X-CSRF-Token',user.csrfToken).send(body);
beforeAll(async () => {
  ctx = await createDatabase(testEnv,{inMemory:true});
  await seedDatabase(ctx);
  app = createApp(ctx.db,testEnv);
  fac = await loginAs('C2335','SastraFaculty#2026');
  admin = await loginAs('admin.demo@sastra.example.edu','SastraAdmin#2026');
  other = await loginAs('SASTRA-FAC-101','SastraFaculty#2026');
  const [meeting] = await ctx.db.select().from(classSessions).where(and(eq(classSessions.sessionDate,'2026-12-08'),eq(classSessions.periodLabel,'P6')));
  id = meeting!.id;
  const [student] = await ctx.db.select().from(students).limit(1);
  studentId = student!.id;
  await ctx.db.insert(studentEnrollments).values({studentId,sectionId:meeting!.sectionId!,semesterId:meeting!.semesterId,academicYearId:meeting!.academicYearId,programId:student!.programId,batchLabel:'2026-2030'});
  await fac.agent.put('/api/timetable/demo-clock').set('X-CSRF-Token',fac.csrfToken).send({enabled:true,localDate:'2026-12-08',localTime:'14:20'});
});
afterAll(async()=>{await ctx.close();});
it('opens unmarked and rejects wrong faculty, incomplete, foreign and disabled marks',async()=>{
  const sheet = await fac.agent.get(route());
  expect(sheet.body.rows).toMatchObject([{studentId,status:'UNMARKED'}]);
  expect(sheet.body.session.derivedStatus.attendanceStatus).toBe('PENDING');
  for (const [who,records,expected] of [
    [other,[{studentId,status:'PRESENT'}],403],[fac,[],400],[fac,[{studentId,status:'UNMARKED'}],400],
    [fac,[{studentId:randomUUID(),status:'ABSENT'}],400],[fac,[{studentId,status:'LATE'}],400],
  ] as const) expect((await post(who,{key:randomUUID(),records})).status).toBe(expected);
  expect(await ctx.db.select().from(attendanceRecords)).toHaveLength(0);
});
it('serializes duplicate submissions, replays an identical retry, and turns the saved meeting green',async()=>{
  const records=[{studentId,status:'PRESENT'}];
  const draft=(who: typeof fac,revision:number)=>who.agent.put(route()+'/draft').set('X-CSRF-Token',who.csrfToken).send({revision,records});
  expect((await draft(other,0)).status).toBe(403);
  expect((await draft(fac,0)).body.revision).toBe(1);
  const restored=await fac.agent.get(route());
  expect(restored.body.rows).toMatchObject(records);
  expect(restored.body.saved).toBeNull();
  expect(restored.body.session.derivedStatus.attendanceStatus).toBe('PENDING');
  expect((await draft(fac,0)).status).toBe(409);
  const input={key:randomUUID(),revision:1,records};
  const results=await Promise.all([post(fac,input),post(fac,input)]);
  expect(results.map(r=>r.status).sort()).toEqual([200,201]);
  expect(results[0]!.body.id).toBe(results[1]!.body.id);
  expect((await draft(fac,1)).status).toBe(409);
  expect((await post(fac,{...input,key:randomUUID()})).status).toBe(409);
  expect((await post(fac,{...input,records:[{studentId,status:'ABSENT'}]})).status).toBe(409);
  expect((await fac.agent.get('/api/timetable/dashboard')).body.currentClass.derivedStatus.attendanceTone).toBe('green');
  expect((await fac.agent.get(route())).body.saved.by).toContain('Mallikaarjunan');
});
it('requires administrator permission and a reason and audits both correction values',async()=>{
  const input={studentId,previous:'PRESENT',status:'ABSENT',reason:'Verified register'};
  const patch=(who: typeof fac,body:object)=>who.agent.patch(route()).set('X-CSRF-Token',who.csrfToken).send(body);
  expect((await patch(fac,input)).status).toBe(403);
  expect((await patch(admin,{...input,reason:' '})).status).toBe(400);
  expect((await patch(admin,input)).status).toBe(200);
  const [audit]=await ctx.db.select().from(auditLogs).where(eq(auditLogs.action,'ATTENDANCE_CORRECTED'));
  expect(audit).toMatchObject({oldValues:{studentId,status:'PRESENT'},newValues:{studentId,status:'ABSENT'},reason:input.reason});
  expect(audit!.actorUserId).toBeTruthy();
  expect(audit!.createdAt).toBeInstanceOf(Date);
});
it('rejects mentor meetings, cancellations and empty rosters and permits a documented admin exception',async()=>{
  const meetings=await ctx.db.select().from(classSessions).where(eq(classSessions.sessionDate,'2026-12-07'));
  const input={key:randomUUID(),records:[{studentId,status:'UNMARKED'}],exceptionReason:'Roster under review'};
  const target=(period:string)=>'/api/attendance/'+meetings.find(m=>m.periodLabel===period)!.id;
  expect((await post(admin,input,target('P7'))).status).toBe(409);
  expect((await post(admin,{key:randomUUID(),records:[]},target('P1'))).status).toBe(400);
  expect((await post(fac,input,target('P3'))).status).toBe(403);
  expect((await post(admin,input,target('P3'))).status).toBe(201);
  await ctx.db.update(classSessions).set({status:'CANCELLED'}).where(eq(classSessions.id,meetings.find(m=>m.periodLabel==='P5')!.id));
  expect((await post(admin,input,target('P5'))).status).toBe(409);
});
