# SASTRA Deemed University — Faculty Student & Academic Management System

Authorized faculty and administration portal for **SASTRA Deemed University**.  
Built cleanly with **React + TypeScript + Vite + Tailwind CSS**, an **Express + TypeScript + Drizzle ORM** backend API, and **Supabase (PostgreSQL + Auth)** support (with an embedded local PostgreSQL engine fallback via `@electric-sql/pglite` when `DATABASE_URL` is omitted in local dev/testing).

> Phases 1–5B cover account administration, import, student records, timetable, attendance, reports, and audit history.
> **Privacy & Access Policy:** Exclusively for authorized faculty and administrators. There is no public self-registration and no student login/portal.

---

## Project Structure

- `shared/` — Shared TypeScript types and Zod validation schemas (`@sastra/shared`)
- `supabase/migrations/` — ordered SQL migrations for PostgreSQL and local PGlite
- `backend/` — Express API server, authentication, CSRF, rate limiting, RBAC + section-scoping middleware, Drizzle ORM, seed script, Vitest suite
- `frontend/` — React + TypeScript + Vite + Tailwind CSS UI shell, login page, faculty dashboard, courses, profile, and admin pages

---

## Setup & Configuration

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env` in the workspace root:

```bash
cp .env.example .env
```

#### Option A: Supabase (Recommended for staging/production)

1. Create a Supabase project and obtain your Postgres connection string (`DATABASE_URL`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. In `.env`, set:
   ```env
   DATABASE_URL=postgresql://postgres.[REF]:[PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
   AUTH_PROVIDER=supabase
   SUPABASE_URL=https://[REF].supabase.co
   SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   SESSION_SECRET=<random-64-char-secret>
   ```
3. Apply all pending migrations with `npm run db:migrate`.
4. Provision your initial admin user in Supabase Auth (or seed locally in `AUTH_PROVIDER=local` mode).

#### Option B: Local Development (Zero external DB required)

With `DATABASE_URL` left blank and `AUTH_PROVIDER=local` (the `.env.example` default), the backend automatically runs an embedded local PostgreSQL instance (`@electric-sql/pglite`) stored in `backend/.pglite-data/` when started through the root npm scripts.

---

## Database Migrate, Seed & Reset

Run migrations:

```bash
npm run db:migrate
```

Seed the local demo accounts and C2335 timetable. This also applies pending migrations and upgrades an existing Phase 2 database in place, preserving its enrollment IDs.

```bash
npm run db:seed
```

Stop the local server and confirm that `DATABASE_URL` is blank and `PGLITE_DATA_DIR` points to your disposable demo database. The following command erases its records and restores the demo seed.

```bash
npm run db:reset
```

### Local Development Synthetic Demo Credentials

*(For local development/demo only — never use these in production.)*

| Role | Email | Faculty ID | Password |
|---|---|---|---|
| **ADMIN** | `admin.demo@sastra.example.edu` | `SASTRA-ADM-001` | `SastraAdmin#2026` |
| **FACULTY** | `ananya.cse@sastra.example.edu` | `SASTRA-FAC-101` | `SastraFaculty#2026` |
| **FACULTY** | `karthik.cse@sastra.example.edu` | `SASTRA-FAC-102` | `SastraFaculty#2026` |
| **FACULTY** | `meera.ece@sastra.example.edu` | `SASTRA-FAC-201` | `SastraFaculty#2026` |
| **FACULTY** | `mallikaarjunan.maths@sastra.example.edu` | `C2335` | `SastraFaculty#2026` |

---

## Phase 3 timetable

Sign in as `C2335`. Select **Tue 14:20 (I-C Now)** on the dashboard to see MAT154 in progress with pending attendance. The demo clock freezes at the selected campus time. **Real Time** resumes the live clock. The Friday lab preset shows one MAT337 meeting from 11:00 to 13:00. The weekly teaching load is 18 hours. Both mentor meetings are attendance-exempt.

The seed generates the odd semester from July 15 through December 20, 2026. MAT154 uses the B.Tech CSE Section I-C enrollment records from Excel Import. The timetable reads the roster count directly from those records.

Under **Admin → Timetable Setup**, add a weekly rule and generate meetings for its semester, or select **One-time extra class**. Record holidays there. Open a dated meeting on the timetable to cancel or reschedule it. Overrides require an explanation and create an audit entry.

Administrators can configure the IANA timezone and bell periods through the existing settings API (`PUT /api/admin/settings/timezone` and `PUT /api/admin/settings/bell_periods`). The period picker uses the configured times for new rules. Existing meetings retain their stored times.

## Phase 4 attendance

Open **Take Attendance** from a teaching meeting on the dashboard or timetable. Marks start Unmarked. The sheet uses the explicit subject-offering roster when present. For a core course with a section-only import, it uses active enrollment in that offering’s section, semester and academic year. Electives require explicit subject membership. Saved sheets retain their submitted membership.

The assigned faculty member or an administrator may submit. Administrators alone may authorize unmarked rows or correct a saved mark with a reason. Both actions are audited. Set the boolean institution settings `attendance_allow_late` and `attendance_allow_excused` through the admin settings API to enable those marks. Both default to false.

## Running the App & Checks

Start both API (`http://localhost:4000`) and Frontend (`http://localhost:5173`):

```bash
npm run dev
```

Run checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Reports and activity

Open **Reports** to filter and preview attendance sheets, percentages, pending sessions, rosters, timetables, or import history. Excel and PDF downloads use the same server-side faculty permissions as previews. The percentage preview shows the active formula. Administrators can change its Late and Excused rules.

The dashboard shows the signed-in user's eight most recent audit events. Administrators can search older events in **Audit Logs** by actor email, action, entity type, and local date range.

## Before using real student data

Obtain university approval for the hosting location, authorized roles, retention period, and backup access. Use synthetic records until approval is in place.

Provision a separate hosted PostgreSQL database with verified TLS, restricted credentials and tested backup restoration. Set the server's `DATABASE_URL` and run migrations. Provision named accounts, change all demo passwords, and disable unused demo accounts before importing any real roster. Reserve seed and reset commands for disposable demo databases.

Serve the app over HTTPS and keep credentials in the hosting platform's secret store. Production trusts one reverse-proxy hop by default. Restrict direct access to the backend and have the proxy overwrite forwarded headers. If your topology differs, set `TRUSTED_PROXY` to the trusted proxy address or subnet. API rate limits are per process.

## Deploy

1. In Neon, create a PostgreSQL project. Open **Connect**, select the database and owner role, turn connection pooling off, and copy the direct connection string. Set its `sslmode` parameter to `verify-full`. [Neon connection guide](https://neon.com/docs/connect/connect-from-any-app)
2. Push the application source and lockfile to your Git provider. In Render, choose **New → Web Service**, connect the repository and deployment branch, select **Node**, and leave the root directory blank. Set the build command to `npm ci --include=dev && npm run build` and the health check path to `/api/health`. [Render web service settings](https://render.com/docs/web-services)
3. Set `NODE_ENV=production`, `PORT=10000`, `AUTH_PROVIDER=local`, and `DATABASE_URL` to the Neon URL. Generate a fresh random `SESSION_SECRET` of at least 32 characters in the provider's secret settings. The built frontend uses the same HTTPS origin as the API.
4. For the **first deploy only**, add `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (16 or more characters, up to 72 UTF-8 bytes). Set the start command to `node backend/dist/db/migrate.js && npm run db:bootstrap-admin && npm start`. Deploy and sign in with that email at the service URL.
5. Set the permanent start command to `npm start`, remove both bootstrap variables, and redeploy. Startup applies outstanding migrations transactionally. The bootstrap script preserves existing credentials on retries. Demo seeding is blocked in production.
6. Verify `/api/health` returns JSON, refresh `/reports` while signed in, and check that an unknown `/api/` URL returns a JSON 404. [Render Express deployment guide](https://render.com/docs/deploy-node-express-app)
#   S A S T R A - F a c u l t y - M a n a g e m e n t -  
 