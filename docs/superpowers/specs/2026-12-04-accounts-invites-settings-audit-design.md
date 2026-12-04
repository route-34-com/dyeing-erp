# Accounts, email invites, settings page and audit log

Date: 2026-12-04. Approved by the owner in conversation; modelled on the LoomArc / JMT shirt ERP.

## Why

The prototype signs people in by picking a team, with no password, and the server trusts a header that says who is
acting. The ERP is about to be used by real teams and is public on Vercel, so people need real accounts, the manager
must be able to bring people in by email, and every change must be traceable.

## Goals

- Real accounts: name, email, username, password, team (`stores`, `lab`, `dyeing`, `finishing`, `qc`, `dispatch`,
  `manager`), status (`invited`, `active`, `disabled`).
- Sign in with username or email + password; cookie session; 5 wrong tries lock that name + address out for 15 min;
  forgot-password emails a 1-hour reset link.
- The server decides who is acting from the session. A team acts only on its own stages (manager on all). Board,
  report and settings are manager-only; team lists are the team's own (manager sees all).
- Manager invites by email + name + team. Link valid 7 days (`/invite#t=…`, token after `#` so it never reaches logs).
  The person picks a username and password and is signed in. Resend, reset link, change team, switch off/on, remove.
  The last active manager can never be removed, demoted or switched off.
- Email through SMTP set in env (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS`
  starttls|ssl|none, `APP_URL`). Without email, or when sending fails, the screen shows the link to copy.
- Settings page (manager only), tabs: Users, Target times, Email (status + test email), Audit log.
- Detailed audit log: every sign-in, failed sign-in, sign-out, invite, resend, join, reset request/done, user change
  and removal, lot created/started/done/failed QC/moved, target time change, test email. Each entry: when, who, action,
  what (lot no. / person), details (fields entered, old → new values), IP. Filters: person, action group, lot / text
  search, date range; newest first, paged.
- Deletes ask in an in-app dialog, never the browser's `confirm()`.

## Non-goals

Roles beyond the seven teams, two-factor sign-in, per-field permissions, email templates editable in the UI.

## Anti-goals

- A token, password or SMTP secret in a log, the audit log, an API answer or the repo.
- Anyone without a manager account reaching another team's actions by editing a request.

## Constraints

- Runs on both SQLite (committed mock data, Vercel demo) and Postgres; one migration `0003` for both.
- `people` keeps its name and ids (steps reference it); new columns are added.
- On Vercel's mock database, accounts and sessions reset when the function restarts (known demo limit).

## Approaches

1. **Port JMT's account model into this app (chosen).** Same flows and messages people already know, proven code
   (scrypt hashes, hashed single-use tokens, session table, lockout). Moderate work, no new dependency.
2. Hosted auth (Clerk, Auth0, Supabase Auth). Less code but a paid outside dependency, a second user store, and
   invites tied to that vendor; rejected.
3. Shared team passwords. Least work but no per-person audit trail, which is the point; rejected.

## Demo

On the mock SQLite data the seed adds one account per team, usernames `stores`, `lab`, `dyeing`, `finishing`, `qc`,
`dispatch`, `manager`, password `demo1234`. The sign-in page shows a "Demo accounts" strip only when the server says
it runs on the mock data (`/api/meta` → `demo: true`). With `DATABASE_URL` set there is no strip and no demo account.

## Left to the builder

Exact copy on screens and emails, audit page layout, test split.
