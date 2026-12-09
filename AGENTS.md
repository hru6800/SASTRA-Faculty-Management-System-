# SASTRA faculty app

- npm workspaces: React, TypeScript, Vite and Tailwind in frontend; Express, TypeScript and Drizzle in backend; shared contracts in shared.
- Local development uses PGlite with an empty DATABASE_URL and AUTH_PROVIDER=local.
- From the root, run `npm install`, copy .env.example to .env, then run `npm run db:migrate` and `npm run db:seed`.
- Start the API and UI with `npm run dev`. Checks are `npm run typecheck`, `npm test`, `npm run lint`, and `npm run build`.
- `npm run db:reset` erases the target database. Use only with disposable demo data.
- Phases 1–5B cover auth/RBAC, Excel import and search, timetable/status, attendance, reports, and audit/UX/security.
- Application No. uniquely identifies students. Register No. is optional. Preserve enrollment history.
- Add ordered migrations. Keep class and attendance status in the central backend module, including timezone and demo-clock handling.
- Scope rosters and exports on the server. Mentor meetings are attendance-exempt. Submitted corrections require permission, a reason and an audit record.
- Keep real credentials, environment files, workbooks and local databases out of Git.
