# Task: Build the Dashboard for MWS Individual Development Program (IDP)

## Context
Migrating a Google Apps Script app (Form + dashboard) to **Svelte + Hono (Bun, TypeScript)**.
This is a migration, NOT a redesign of the business logic. Keep the calculation logic identical to the legacy app, except the additions noted below.
Auth is SSO from "central" (same as other MWS projects). User identity (email, name, unit, role) comes from central, there is no users/roles/units table.

Roles: `user`, `admin` (= legacy "leader"), `super_admin` (= MAD Labs).

## Database (already exists)
```
activities(id, user_email, user_name, unit, category, description, minutes INTEGER,
           activity_date DATE, source, created_by, created_at, updated_at, deleted_at)
evidence(id, activity_id, storage, drive_file_id, legacy_url, original_name, mime, size_bytes, created_at)
```
Always exclude rows where `deleted_at IS NOT NULL`. Minutes are stored as integers; display as hours (`minutes / 60`).

## Routes to build
- `/dashboard`  -> personal dashboard (all roles)
- `/staff`      -> staff dashboard (admin and super_admin only): unit filter, staff filter, stat cards, same radar + summary table

Both pages share the same components. `/staff` adds filters and stat cards.

## Categories and yearly targets (hours)
Career 200, Physical Health 25, Spirituality 25, Mental Health 25, Community Involvement 25.
Keep as constants in a shared file (easy to move to DB later).

## Period filters
Segmented control: **Weekly | Monthly | Semester | Yearly**, plus a picker depending on the period.
- Academic year runs July to June. `academicYear(date) = month >= July ? "Y/Y+1" : "Y-1/Y"`
- Weekly: Monday to Sunday of the selected week (default: current week)
- Monthly: selected month (default: current)
- Semester: Sem 1 = Jul-Dec, Sem 2 = Jan-Jun, within the selected academic year (default: current semester). Unlike legacy, semester is selectable per academic year.
- Yearly: whole selected academic year (default: current)
- Pickers only list periods that have data, but always include the current one.

## Calculations (per category)
```
period_target = yearly_target / divisor      // weekly 52, monthly 12, semester 2, yearly 1
achieved      = SUM(minutes) / 60
// personal view or a single selected staff:
rate = achieved / period_target * 100
// aggregate view (Overall unit / All Units):
avg_achieved = achieved / COUNT(DISTINCT user_email)   // guard against 0
rate = avg_achieved / period_target * 100
last_update = MAX(activity_date) in the filtered data, per category
status: green if < 7 days ago, yellow if < 14 days, red otherwise, "N/A" if no data
```
- Always return all 5 categories, zero-filled, so the radar always has 5 axes.
- Progress bar clamps at 100%; the number and the radar value are NOT clamped.
- Weekly targets are tiny (e.g. 25/52 = 0.48h). For weekly, show hours achieved prominently and keep the percentage secondary.
- Stat cards (staff view only): unique participants, total submissions, total hours (1 decimal).

## Access rules (enforce on the backend, not just the UI)
- `user`: only own data (`user_email = session.email`). The staff endpoint returns 403.
- `admin`, `super_admin`: can query any unit/staff. (TODO flag: may be restricted to the admin's own unit later; implement the unit scope check in ONE place so it is easy to change.)
- Never trust email/unit from query params for the personal endpoint; always use the session.

## API (Hono)
```
GET /api/dashboard/me?period=&value=
GET /api/dashboard/staff?period=&value=&unit=&email=      // admin+
GET /api/dashboard/periods?scope=me|staff&unit=&email=    // available months/academic years
GET /api/dashboard/units                                   // admin+, units that have data
GET /api/dashboard/staff-list?unit=                        // admin+, [{name,email}]
```
Response shape:
```ts
{
  summary: Record<Category, { achieved: number; target: number; rate: number;
                              lastUpdate: string | null; status: 'green'|'yellow'|'red'|'none' }>,
  stats?: { participants: number; submissions: number; totalHours: number }, // staff view
  isAggregate: boolean
}
```
Put the date-range and academic-year helpers in a shared pure module with unit tests (week boundaries, July rollover, semester edges, year boundary).
Use a single SQL query with GROUP BY category and parameter binding. No string-concatenated SQL.

## UI requirements
- Layout: simple admin-dashboard style, similar to the admin section of mws-website. Mobile-first and responsive (filters collapse, stat cards stack, table scrolls horizontally).
- Components: `PeriodFilter`, `StatCards`, `RadarChart` (Chart.js, 0-100 suggested scale, show % ticks), `SummaryTable` (category with color dot, hours "x / target", progress bar + %, last-update status pill), plus a link to `/idp` for the activity log.
- Color per category and status pill colors (green/yellow/red) defined as CSS variables so I can restyle later.
- States: loading skeleton, empty state ("No submissions yet this week/month/semester/academic year"), error state with retry.
- Aggregate view shows "(avg)" next to hours.
- Header title changes: "My IDP Self Learning Report" / "<Name>'s Report" / "<Unit> - Staff Report" / "All Staff Learning Report".
- Keep the base UI plain and clean; I will do the final UI/UX tweaks myself, so prefer clear component boundaries and CSS variables over fancy styling.

## Out of scope
Activity CRUD, file upload, audit log page, import script (handled separately).

## Deliverables
1. Shared helpers + tests, 2. Hono routes with role checks, 3. Svelte components and the two pages, 4. Short README section describing the endpoints and the calculation rules.
Ask before changing any rule above.
