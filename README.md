# Dye House ERP

Work-flow ERP prototype for a fabric dyeing unit. Each team (Stores, Lab, Dyeing, Finishing, Quality check, Dispatch)
sees only its own work list; pressing **Done** sends a lot to the next team. The manager sees every lot on a board,
what is late, and a late report.

**Stack:** FastAPI + Postgres + Alembic (`backend/`), React + TypeScript + Vite + Tailwind + shadcn (`frontend/`).

## Run locally

```sh
createdb dyeing_erp
cd backend && uv venv .venv && uv pip install -r requirements.txt   # once
.venv/bin/python -m app.cli seed      # example role accounts + 12 lots (local only)
cd .. && ./start.sh                   # http://localhost:4700
```

Login is a demo: pick a role; username and password are not checked yet.

## Tests

```sh
cd backend && .venv/bin/python -m pytest -q
```

`demo-video/` holds the script that records the walkthrough video.
