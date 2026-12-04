# Accounts, invites, settings and audit log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace pick-a-team sign-in with real accounts, email invites, a manager Settings page and a detailed audit log.

**Architecture:** Port JMT's account model: `people` gains login columns; `sessions`, `auth_tokens`, `audit_log` tables
(migration `0003`, SQLite + Postgres). FastAPI dependency `current_person` reads the session cookie; every write calls
`audit.record`. React reads `/api/me`, shows Login / Invite / Reset pages and a tabbed Settings page.

**Tech Stack:** FastAPI, SQLAlchemy Core, Alembic, stdlib `hashlib.scrypt` + `smtplib`, React 19, TanStack Query, shadcn.

**Spec:** `docs/superpowers/specs/2026-12-04-accounts-invites-settings-audit-design.md`

## Global Constraints

- Teams: `stores`, `lab`, `dyeing`, `finishing`, `qc`, `dispatch`, `manager`. Status: `invited`, `active`, `disabled`.
- Invite link 7 days, reset link 1 hour, single use, stored as sha256 only; links are `/invite#t=…`, `/reset#t=…`.
- Lockout: 5 wrong tries per username + IP → 15 minutes.
- Passwords ≥ 8 characters; usernames `[a-z0-9._-]{2,32}`.
- Session cookie `dye_session`, httpOnly, SameSite=Lax, `Secure` when `COOKIE_SECURE`; 30 days.
- SMTP env: `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS` (starttls|ssl|none), `APP_URL`.
- Demo accounts only on the mock SQLite data: usernames = team keys, password `demo1234`.
- Deletes confirm in an in-app AlertDialog. No inline comments; one-line docstrings.

## Review Focus

- Request with another team's lot id from a team account → 403 with "This lot is with <team> now" (test in Task 2).
- Demoting / disabling / removing the last active manager → 400, also when it is yourself (test in Task 3).
- Expired or reused invite link → "This link has expired or was already used. Ask for a new one." (test in Task 3).
- Email set up but SMTP refuses → invite still succeeds and returns the link with a warning (test in Task 3).
- Audit details never contain a password or token (test in Task 4).

---

### Task 1: Schema and accounts core

**Files:** Create `backend/migrations/versions/0003_accounts.py`, `backend/app/auth/passwords.py`,
`backend/app/auth/sessions.py`, `backend/app/auth/lockout.py`. Modify `backend/app/cli.py` (demo accounts in seed).
Test `backend/tests/test_auth.py`.

**Interfaces — Produces:**
- `people` + `email TEXT UNIQUE`, `username TEXT UNIQUE`, `password_hash TEXT NOT NULL DEFAULT '!'`,
  `status TEXT NOT NULL DEFAULT 'active'`, `created_at`, `last_login_at`.
- `sessions(id, person_id, token_hash UNIQUE, created_at, expires_at, ip, user_agent)`,
  `auth_tokens(id, person_id, kind invite|reset, token_hash UNIQUE, expires_at, used_at, created_by)`,
  `audit_log(id, at, person_id NULL, action, entity, entity_id, label, details TEXT json, ip)`.
- `hash_password(pw) -> str`, `verify_password(pw, stored) -> bool`, `token_hash(t) -> str`,
  `check_new_user(username, pw) -> str | None`.
- `create_session(conn, request, response, person_id)`, `end_session(conn, request, response)`,
  `session_person(conn, request) -> dict | None`.
- `Lockout().minutes_left(key)`, `.fail(key)`, `.clear(key)`.

- [ ] Test `test_login_sets_cookie_and_me`: seeded demo `manager`/`demo1234` → 200, cookie set, `/api/me` role `manager`.
- [ ] Test `test_wrong_password_locks_after_five`: 5×401 then 429 "Too many wrong attempts".
- [ ] Implement, run `pytest -q` on SQLite and Postgres, commit.

### Task 2: Server decides who acts

**Files:** Modify `backend/app/api/routes.py`, `backend/app/flow.py`; create `backend/app/api/deps.py`. Test
`backend/tests/test_flow.py` (switch from `X-Person` to signed-in clients).

**Interfaces — Produces:** `CurrentPerson` (401 "Please sign in"), `require_manager` (403 "Only the manager can do this").
`/api/login` {username|email, password}, `/api/logout`, `/api/me`, `/api/meta` → `{demo: bool, demo_accounts: [...]}`.
`/api/todo/{role}`: own team or manager; `/api/board`, `/api/report`, `PUT /api/stages/{key}`: manager.

- [ ] Test `test_team_cannot_act_on_other_team`: lab session finishing an inward lot → 403.
- [ ] Test `test_board_needs_manager`: stores session `/api/board` → 403, no session → 401.
- [ ] Port existing flow tests to sessions; run both DBs; commit.

### Task 3: Invites, resets, user management, email

**Files:** Create `backend/app/services/access.py`, `tokens.py`, `mailer.py`, `email_templates.py`,
`backend/app/api/users.py`, `backend/app/api/auth_links.py`. Modify `backend/app/core/config.py` (SMTP + `app_url`).
Test `backend/tests/test_access.py`.

**Interfaces — Produces:** `POST /api/users/invite {email,name,role}` → `{id, emailed, link?, warning?}`;
`POST /api/users/{id}/resend-invite`, `/reset-link`; `PUT /api/users/{id} {name,email,role,status}`;
`DELETE /api/users/{id}`; `GET /api/users`; `POST /api/auth/invite {token}` → `{email,name,role}`;
`/api/auth/accept-invite {token,username,password}`; `/api/auth/forgot-password {email}`;
`/api/auth/reset-password {token,password}`; `GET /api/settings/email`; `POST /api/settings/email/test {to}`.

- [ ] Tests: invite without SMTP returns link; accept joins and signs in; reused link refused with the exact
  message; last manager cannot be demoted, disabled or removed; SMTP failure (monkeypatched) returns link + warning;
  removing yourself refused.
- [ ] Implement; run both DBs; commit.

### Task 4: Audit log

**Files:** Create `backend/app/services/audit.py`, `backend/app/api/audit.py`. Modify every write path.
Test `backend/tests/test_audit.py`.

**Interfaces — Produces:** `record(conn, person_id, action, entity=None, entity_id=None, label=None, details=None, ip=None)`;
`GET /api/audit?person=&group=&q=&from=&to=&before=` → `{entries: [...], next: id|null}` (50 per page, newest first).
Actions: `auth.login`, `auth.login_failed`, `auth.logout`, `user.invite`, `user.invite_resent`, `user.joined`,
`user.reset_link`, `user.reset_requested`, `user.reset_done`, `user.change` (old → new), `user.remove`,
`lot.create`, `lot.start`, `lot.done` (fields entered), `lot.fail_qc`, `lot.move`, `stage.target` (old → new),
`email.test`. Groups: `auth`, `user`, `lot`, `setting`.

- [ ] Test: full lot flow writes create/start/done/fail_qc/move entries with lot no. labels; filters by group and q.
- [ ] Test: no entry's details contain `password`, `token` or the token value.
- [ ] Implement; run both DBs; commit.

### Task 5: Frontend — sign-in, invite, reset

**Files:** Modify `frontend/src/lib/api.ts` (no `X-Person`; credentials same-origin), `lib/me.ts` (`useMe` from
`/api/me`), `features/pick.tsx` → login form + demo strip, `app/router.tsx`. Create `features/auth-links.tsx`
(InvitePage, ResetPage, ForgotDialog).

- [ ] `npx tsc -b --noEmit`, build, browser check: demo sign-in, wrong password message, invite link page.
- [ ] Commit.

### Task 6: Frontend — Settings page and audit view

**Files:** Create `features/settings/{settings-page,users-tab,email-tab,audit-tab}.tsx`; move targets into a tab;
`app/layout.tsx` nav (Settings for manager, signed-in name, sign-out). Delete confirm via `components/ui/alert-dialog`.

- [ ] Typecheck, build, browser check every tab at 1536×816 and 390 wide; commit.

### Task 7: Ship

- [ ] Rebuild `data/mock.db` (`python -m app.cli mock`), full tests both DBs, push branch, deploy, check live sign-in.
