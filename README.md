# Evergreen Fabric Process · Dye House ERP

ERP for a towel dyeing unit, from customer order to delivery.

1. **Office** enters the sales order and the grey fabric received.
2. **Lab** records lab dips (options A, B, C) and the one the buyer approved.
3. The **manager** keeps the recipe master: baths with % of fabric weight or GPL (grams per litre).
4. **Dyeing** plans a batch from an order, a grey lot, a recipe and a machine. The app works out kg and grams of every
   chemical and prints the lot card and job card.
5. The batch moves Dyeing → Hydro → Dryer → Cropping (when ordered) → Checking → Packing → Delivery. Each team sees its own
   work list and presses **Done**; a batch that fails checking goes back to dyeing.

The manager also has the dashboard, floor board, late report, lists, users & access, audit trail and settings.

**Stack:** FastAPI + SQLite or Postgres + Alembic (`backend/`), React + TypeScript + Vite + Tailwind + shadcn (`frontend/`).

## Run locally

```sh
cd backend && uv venv .venv && uv pip install -r requirements.txt   # once
cd .. && ./start.sh                                                  # http://localhost:4700
```

With no `DATABASE_URL` the app uses the committed demo data (`data/mock.db`), copied to `data/dev.db` with its times
moved up to now. Rebuild the demo data with `python -m app.cli mock`. Set `DATABASE_URL=postgresql://…` to use Postgres.

Sign-in checks are off while `AUTH_REQUIRED` is unset: any name signs in as the manager, a team username
(`office`, `lab`, `dyeing`, `finishing`, `cropping`, `qc`, `dispatch`) as that team. Set `AUTH_REQUIRED=true` for real accounts,
email invites and password resets (SMTP settings in `backend/.env`).

## Load the company's lists

`python -m app.cli load "<folder>"` adds customers, suppliers, chemicals and dyes, warehouses and floor staff (name and
job only) from the company's spreadsheets. Names already there are skipped. Never commit those spreadsheets: they hold
private staff and bank details. Machines are added in the app under Lists.

## Tests

```sh
cd backend && .venv/bin/python -m pytest -q          # SQLite
DATABASE_URL=postgresql://… .venv/bin/python -m pytest -q
```

## Deploy

Vercel deploys every push to `main` (Git connection). GitHub Actions runs the tests on every push and pull request.
Live: https://dyeing-erp.vercel.app · https://evergreen-erp.route34solutions.com
