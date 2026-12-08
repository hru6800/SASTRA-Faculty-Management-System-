# SASTRA Deemed University — Faculty Student & Academic Management System

Authorized faculty and administration portal for **SASTRA Deemed University**.  
Built cleanly with **React + TypeScript + Vite + Tailwind CSS**, an **Express + TypeScript + Drizzle ORM** backend API, and **Supabase (PostgreSQL + Auth)** support (with an embedded local PostgreSQL engine fallback via `@electric-sql/pglite` when `DATABASE_URL` is omitted in local dev/testing).

> **Scope Notice:** Currently implementing **Phase 1 (Foundation, Auth, Roles, Schema)**. Timetable, Attendance, Excel Import, and Reports will be added in Phases 2–5.  
> **Privacy & Access Policy:** Exclusively for authorized faculty and administrators. There is no public self-registration and no student login/portal.

---

## Project Structure

- `shared/` — Shared TypeScript types and Zod validation schemas (`@sastra/shared`)
- `supabase/migrations/` — PostgreSQL / Supabase SQL schema migrations (`0001_phase1_foundation.sql`)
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
3. Push the SQL migration in `supabase/migrations/0001_phase1_foundation.sql` via `supabase db push` or `npm run db:migrate`.
4. Provision your initial admin user in Supabase Auth (or seed locally in `AUTH_PROVIDER=local` mode).

#### Option B: Local Development (Zero external DB required)

With `DATABASE_URL` left blank and `AUTH_PROVIDER=local` (the `.env.example` default), the backend automatically runs an embedded local PostgreSQL instance (`@electric-sql/pglite`) stored in `.pglite-data/`.

---

## Database Migrate, Seed & Reset

Run migrations:

```bash
npm run db:migrate
```

Seed synthetic demo data (1 admin, 3 faculty, 2 departments, 2 semesters, 3 sections, 4 subjects, 5 offerings, and teaching assignments):

```bash
npm run db:seed
```

Reset and re-seed the synthetic demo database:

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

---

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
