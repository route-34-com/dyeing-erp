# Emsworth · Dye House ERP

Work-flow ERP for a fabric dyeing unit. Each team (Stores, Lab, Dyeing, Finishing, Quality check, Dispatch) sees its
own work list; pressing **Done** sends a lot to the next team. The manager sees the dashboard, floor board, late report,
users & access, audit trail and settings.

**Stack:** FastAPI + SQLite or Postgres + Alembic (`backend/`), React + TypeScript + Vite + Tailwind + shadcn (`frontend/`).

## Run locally

```sh
cd backend && uv venv .venv && uv pip install -r requirements.txt   # once
cd .. && ./start.sh                                                  # http://localhost:4700
```

With no `DATABASE_URL` the app uses the committed demo data (`data/mock.db`), copied to `data/dev.db` with its times
moved up to now. Rebuild the demo data with `python -m app.cli mock`. Set `DATABASE_URL=postgresql://…` to use Postgres.

Sign-in checks are off while `AUTH_REQUIRED` is unset: any name signs in as the manager, a team username
(`stores`, `lab`, `dyeing`, `finishing`, `qc`, `dispatch`) as that team. Set `AUTH_REQUIRED=true` for real accounts,
email invites and password resets (SMTP settings in `backend/.env`).

## Tests

```sh
cd backend && .venv/bin/python -m pytest -q          # SQLite
DATABASE_URL=postgresql://… .venv/bin/python -m pytest -q
```

## Deploy

Vercel deploys every push to `main` (Git connection). GitHub Actions runs the tests on every push and pull request.
Live: https://dyeing-erp.vercel.app · https://emsworth-erp.route34solutions.com
