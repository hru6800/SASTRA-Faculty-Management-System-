import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../app.js';
import type { AppEnv } from '../config/env.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import { sections, students, subjectOfferings } from '../db/schema.js';
import { seedDatabase } from '../db/seed.js';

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
  LOGIN_RATE_LIMIT_MAX_ATTEMPTS: 100,
};

describe('Phase 1: Authentication, RBAC, and Section Scoping', () => {
  let dbCtx: DatabaseContext;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    dbCtx = await createDatabase(testEnv, { inMemory: true });
    await seedDatabase(dbCtx, { reset: true });
    app = createApp(dbCtx.db, testEnv);
  });

  afterAll(async () => {
    await dbCtx.close();
  });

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
      loginRes,
      csrfToken: (loginRes.body.csrfToken as string) || csrfToken,
    };
  }

  it('allows valid faculty login via email and issues HttpOnly session cookie', async () => {
    const { loginRes, agent } = await loginAs(
      'ananya.cse@sastra.example.edu',
      'SastraFaculty#2026',
    );
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('FACULTY');
    expect(loginRes.body.user.facultyProfile.facultyCode).toBe('SASTRA-FAC-101');

    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.includes('sastra_session=') && c.includes('HttpOnly'))).toBe(
      true,
    );

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('ananya.cse@sastra.example.edu');
  });

  it('allows valid faculty login via Faculty ID', async () => {
    const { loginRes } = await loginAs('SASTRA-FAC-102', 'SastraFaculty#2026');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('karthik.cse@sastra.example.edu');
  });

  it('rejects invalid credentials with 401', async () => {
    const { loginRes } = await loginAs(
      'ananya.cse@sastra.example.edu',
      'WrongPassword123',
    );
    expect(loginRes.status).toBe(401);
    expect(loginRes.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownRes = await loginAs('nobody@sastra.example.edu', 'AnyPass123');
    expect(unknownRes.loginRes.status).toBe(401);
  });

  it('blocks faculty from accessing admin-only routes', async () => {
    const { agent, csrfToken } = await loginAs(
      'ananya.cse@sastra.example.edu',
      'SastraFaculty#2026',
    );

    const getRes = await agent.get('/api/admin/faculty');
    expect(getRes.status).toBe(403);
    expect(getRes.body.error.code).toBe('FORBIDDEN_ROLE');

    const postRes = await agent
      .post('/api/admin/departments')
      .set('X-CSRF-Token', csrfToken)
      .send({ code: 'MECH', name: 'Mechanical Engineering' });
    expect(postRes.status).toBe(403);

    const auditRes = await agent.get('/api/admin/audit-logs');
    expect(auditRes.status).toBe(403);
  });

  it('filters administrator audit history and scopes recent activity to the signed-in faculty',async()=>{
    const admin=await loginAs('admin.demo@sastra.example.edu','SastraAdmin#2026');
    const email='ananya.cse@sastra.example.edu';
    const faculty=await loginAs(email,'SastraFaculty#2026');
    const audit=await admin.agent.get('/api/admin/audit-logs').query({actor:email,action:'LOGIN',page:1}).expect(200);
    expect(audit.body.items.length).toBeGreaterThan(0);
    for(const item of audit.body.items) {expect(item.actorEmail).toBe(email);expect(item.action).toContain('LOGIN');}
    const dashboard=await faculty.agent.get('/api/timetable/dashboard').expect(200);
    const ids=new Set(dashboard.body.recentActivity.map((item:{id:string})=>item.id));
    expect(ids.has(audit.body.items[0].id)).toBe(true);
    const empty=await admin.agent.get('/api/admin/audit-logs').query({from:'2099-01-01T00:00:00.000Z'}).expect(200);
    expect(empty.body.items).toEqual([]);
  });

  it('sets security headers, allows the frontend origin and requires CSRF on login',async()=>{
    const health=await request(app).get('/api/health').set('Origin',testEnv.FRONTEND_ORIGIN).expect(200);
    expect(health.headers['access-control-allow-origin']).toBe(testEnv.FRONTEND_ORIGIN);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['cache-control']).toBe('no-store');
    await request(app).get('/api/health').set('Origin','https://other.example').expect(403);
    await request(app).post('/api/auth/login').send({}).expect(403);
  });

  it('blocks faculty from accessing unassigned sections and offerings while allowing assigned ones', async () => {
    // Ananya (SASTRA-FAC-101) is assigned to CSE Sec A, NOT ECE Sec A
    const { agent } = await loginAs(
      'ananya.cse@sastra.example.edu',
      'SastraFaculty#2026',
    );

    const assignedRes = await agent.get('/api/faculty/assignments');
    expect(assignedRes.status).toBe(200);
    expect(assignedRes.body.items.length).toBeGreaterThan(0);

    const assignedSectionId = assignedRes.body.items[0].sectionId as string;
    const assignedOfferingId = assignedRes.body.items[0].offeringId as string;

    const okSection = await agent.get(`/api/faculty/sections/${assignedSectionId}`);
    expect(okSection.status).toBe(200);

    const okOffering = await agent.get(`/api/faculty/offerings/${assignedOfferingId}`);
    expect(okOffering.status).toBe(200);

    // Find an unassigned section (e.g. Section A in ECE or Section B in CSE)
    const allSections = await dbCtx.db
      .select()
      .from(sections)
      .where(eq(sections.name, 'B'));
    const unassignedSection = allSections[0];
    expect(unassignedSection).toBeDefined();

    const blockedSection = await agent.get(
      `/api/faculty/sections/${unassignedSection!.id}`,
    );
    expect(blockedSection.status).toBe(403);
    expect(blockedSection.body.error.code).toBe('FORBIDDEN_SECTION_SCOPE');

    const allOfferings = await dbCtx.db
      .select()
      .from(subjectOfferings)
      .where(eq(subjectOfferings.sectionId, unassignedSection!.id));
    const blockedOffering = await agent.get(
      `/api/faculty/offerings/${allOfferings[0]!.id}`,
    );
    expect(blockedOffering.status).toBe(403);
    expect(blockedOffering.body.error.code).toBe('FORBIDDEN_OFFERING_SCOPE');
  });

  it('rejects inactive users on login and revokes existing sessions upon deactivation', async () => {
    // Admin creates a temporary faculty user, logs them in, then deactivates them
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    expect(admin.loginRes.status).toBe(200);

    const deptsRes = await admin.agent.get('/api/admin/departments');
    const deptId = deptsRes.body.items[0].id as string;

    const createRes = await admin.agent
      .post('/api/admin/faculty')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        email: 'temp.faculty@sastra.example.edu',
        password: 'TempPassword#2026',
        role: 'FACULTY',
        facultyCode: 'SASTRA-FAC-999',
        fullName: 'Dr. Temp Faculty',
        departmentId: deptId,
      });
    expect(createRes.status).toBe(201);
    const createdUserId = createRes.body.item.userId as string;

    // Temp faculty logs in while active
    const temp = await loginAs('temp.faculty@sastra.example.edu', 'TempPassword#2026');
    expect(temp.loginRes.status).toBe(200);

    // Admin deactivates temp faculty
    const deactivateRes = await admin.agent
      .patch(`/api/admin/faculty/${createdUserId}`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);

    // Existing session is immediately rejected
    const oldSessionMe = await temp.agent.get('/api/auth/me');
    expect(oldSessionMe.status).toBe(401);

    // New login attempt is rejected as inactive
    const blockedLogin = await loginAs(
      'temp.faculty@sastra.example.edu',
      'TempPassword#2026',
    );
    expect(blockedLogin.loginRes.status).toBe(403);
    expect(blockedLogin.loginRes.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('enforces CSRF protection on cookie-authenticated mutations and invalidates sessions on logout', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');

    const missingCsrf = await admin.agent
      .post('/api/admin/departments')
      .send({ code: 'CIVIL', name: 'Civil Engineering' });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe('CSRF_INVALID');

    const logoutRes = await admin.agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', admin.csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await admin.agent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('has no student login route and no public registration route', async () => {
    const res1 = await request(app).post('/api/student/login').send({});
    expect(res1.status).toBe(404);

    const res2 = await request(app).post('/api/auth/student/login').send({});
    expect(res2.status).toBe(404);

    const res3 = await request(app).post('/api/auth/register').send({});
    expect(res3.status).toBe(404);

    const res4 = await request(app).post('/api/auth/signup').send({});
    expect(res4.status).toBe(404);
  });

  it('stores application_number as required unique ID and allows nullable register_number', async () => {
    const seededStudents = await dbCtx.db.select().from(students);
    expect(seededStudents.length).toBeGreaterThanOrEqual(3);
    const withNullReg = seededStudents.find((s) => s.registerNumber === null);
    expect(withNullReg).toBeDefined();
    expect(withNullReg?.applicationNumber).toBe('002400202');
  });
});
